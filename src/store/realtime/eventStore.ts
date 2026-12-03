import { logger } from "@argon/core";
import { defineStore } from "pinia";
import { Subject } from "rxjs";
import { nextTick } from "vue";
import type { IonPartial } from "@argon-chat/ion.webcore";
import { useApi } from "@/store/system/apiStore";
import { useBus } from "@/store/realtime/busStore";
import { useMe } from "@/store/auth/meStore";
import { db } from "@/store/db/dexie";
import { onSessionReset } from "@/store/system/sessionLifecycle";
import { useUserStore } from "@/store/data/userStore";
import { useChannelStore } from "@/store/data/channelStore";
import { useArchetypeStore } from "@/store/data/archetypeStore";
import { useSpaceStore } from "@/store/data/serverStore";
import { useRealtimeStore } from "@/store/realtime/realtimeStore";
import {
  type ArgonChannel,
  type ArgonMessage,
  type ChannelCreated,
  type ChannelModified,
  type ChannelModifiedV2,
  type ChannelRemoved,
  type JoinedToChannelUser,
  type JoinToServerUser,
  type LeavedFromChannelUser,
  type VoiceMemberStateChanged,
  type MessageSent,
  type MessageUpdated,
  type MessageDeleted,
  type MessagePublished,
  type OnUserPresenceActivityChanged,
  type OnUserPresenceActivityRemoved,
  type RecordEnded,
  type RecordStarted,
  type UserChangedStatus,
  type UserUpdated,
  type ArchetypeCreated,
  type ArchetypeChanged,
  type ArchetypeRemoved,
  type ArchetypesReordered,
  type ChannelGroup,
  ChannelGroupCreated,
  ChannelGroupModified,
  ChannelGroupRemoved,
  ChannelGroupReordered,
  ChannelReordered,
  SpaceDetailsUpdated,
  SpaceBoostUpdated,
  type SpaceDeletionScheduled,
  type SpaceDeletionCancelled,
  type ReadStateUpdated,
  type SystemNotificationReceived,
  type MuteSettingsChanged,
  type BatchMentionOccurred,
  type DirectMessageSent,
  type ReactionAdded,
  type ReactionRemoved,
  type SpaceExpressionsChanged,
} from "@argon/glue";
import { useExpressionsStore } from "@/store/data/expressionsStore";
import { useNotificationStore } from "@/store/data/notificationStore";
import { useFeatureFlags } from "@/store/features/featureFlagsStore";
import { useBotInteraction } from "@/composables/useBotInteraction";
import { useScheduledPostsStore } from "@/store/data/scheduledPostsStore";
import { useConnectionsStore } from "@/store/features/connectionsStore";

export const useEventStore = defineStore("events", () => {
  const bus = useBus();
  const api = useApi();
  const me = useMe();
  const userStore = useUserStore();
  const channelStore = useChannelStore();
  const archetypeStore = useArchetypeStore();
  const realtimeStore = useRealtimeStore();
  const spaceStore = useSpaceStore();

  const onNewMessageReceived = new Subject<ArgonMessage>();
  // The server replaced a message whole after MessageSent — a link preview the crawler finished
  // late. Consumers swap the message in place; there is no diff to apply.
  const onMessageUpdated = new Subject<ArgonMessage>();
  // A message was taken down — by its author or by a moderator. Consumers drop it from view and cache.
  const onMessageDeleted = new Subject<MessageDeleted>();
  // An announcement went out to the channels following this one.
  const onMessagePublished = new Subject<MessagePublished>();
  const onReactionAdded = new Subject<ReactionAdded & { spaceId: string }>();
  const onReactionRemoved = new Subject<ReactionRemoved & { spaceId: string }>();

  const pendingUserFetches = new Map<string, Promise<void>>();

  // Seamless account switch: drop in-flight user-fetch dedup entries from the old account.
  onSessionReset(() => {
    pendingUserFetches.clear();
  });

  /**
   * Check if userId is a guest user by GUID prefix
   * Guest users have GUID starting with ccccfcfa
   */
  const isGuestUser = (userId: string): boolean => {
    return userId.toLowerCase().startsWith('ccccfcfa');
  };

  const ensureUser = async (spaceId: string, userId: string): Promise<boolean> => {
    // Guest users don't exist on the server, skip fetching
    if (isGuestUser(userId)) {
      logger.debug(`[EventStore] Skipping fetch for guest user ${userId}`);
      return false;
    }

    let user = await userStore.getUser(userId);
    if (user) return true;

    const pending = pendingUserFetches.get(userId);
    if (pending) {
      await pending;
      return !!(await userStore.getUser(userId));
    }

    const fetchPromise = (async () => {
      try {
        logger.debug(`[EventStore] Fetching user ${userId} from API...`);
        const userData = await api.serverInteraction.PrefetchUser(spaceId, userId);
        await userStore.trackUser(userData);
        logger.debug(`[EventStore] User ${userId} fetched and cached`);
      } catch (error) {
        logger.error(`[EventStore] Failed to fetch user ${userId}:`, error);
      } finally {
        pendingUserFetches.delete(userId);
      }
    })();

    pendingUserFetches.set(userId, fetchPromise);
    await fetchPromise;
    return !!(await userStore.getUser(userId));
  };

  const refetchChannel = async (spaceId: string, channelId: string, event: string) => {
    const list = await api.channelInteraction.GetChannels(spaceId, channelId);
    const fresh = Array.from(list).find((c) => c.channel.channelId === channelId)?.channel;
    if (fresh) await channelStore.trackChannel(fresh);
    else logger.warn(`[EventStore] ${event} for a channel the server no longer lists`, channelId);
  };

  // The patch carries only the fields that changed: a present key is the new value, null clears
  // it. Applied to the Dexie row and to the live voice copy; a channel we do not have yet is
  // fetched whole instead.
  const applyChannelPatch = async (spaceId: string, channelId: string, patch: IonPartial<ArgonChannel>) => {
    const current = await db.channels.get(channelId);
    if (!current) {
      await refetchChannel(spaceId, channelId, "ChannelModifiedV2");
      return;
    }
    const updated: ArgonChannel = { ...current };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      (updated as unknown as Record<string, unknown>)[key] = value;
    }
    await channelStore.trackChannel(updated);
    realtimeStore.updateRealtimeChannel(updated);
  };

  // The bus outlives any one sign-in and the boot sequence re-runs every step on a retry (up to
  // eleven times), so without this guard each attempt stacked another full set of handlers and
  // every server event was then processed N times over.
  let subscribed = false;
  const subscribeToEvents = () => {
    if (subscribed) return;
    subscribed = true;
    const notificationStore = useNotificationStore();
    notificationStore.subscribeToEvents();

    // Linked accounts and listen-along: personal events, wanted whether or not settings ever open.
    useConnectionsStore().subscribe();

    const featureFlags = useFeatureFlags();
    featureFlags.subscribeToEvents(() => me.me?.userId);

    const botInteraction = useBotInteraction();
    botInteraction.subscribe();

    // The author hears when a scheduled post goes out or fails, whichever channel is open.
    useScheduledPostsStore().listen();

    bus.onServerEvent<ChannelCreated>("ChannelCreated", (x) => {
      void (async () => {
        try {
          const server = await db.servers.get(x.spaceId);
          if (server) {
            await channelStore.trackChannel(x.data);
            setTimeout(() => {
              realtimeStore.initRealtimeChannel(x.data);
            }, 0);
          } else {
            logger.error("recollect server required, maybe bug");
          }
        } catch (error) {
          logger.error("Error handling ChannelCreated", error);
        }
      })();
    });

    bus.onServerEvent<ChannelRemoved>("ChannelRemoved", (x) => {
      void (async () => {
        try {
          // The room I am talking in is gone (voice-broadcast.md, case 9): hang up before the
          // row goes, so nothing keeps pointing at a channel that no longer exists.
          const { useUnifiedCall } = await import("@/store/media/unifiedCallStore");
          const voice = useUnifiedCall();
          if (voice.connectedVoiceChannelId === x.channelId) await voice.leave();
          realtimeStore.removeRealtimeChannel(x.channelId);
          await channelStore.removeChannel(x.channelId);
          notificationStore.forgetChannel(x.channelId);
        } catch (error) {
          logger.error("Error handling ChannelRemoved", error);
        }
      })();
    });

    bus.onServerEvent<ChannelModified>("ChannelModified", (x) => {
      void (async () => {
        try {
          // The event only names the fields that changed; the channel itself is re-read so a
          // rename, a cooldown or a bitrate change lands in the sidebar and the settings sheet on
          // every client, not only on the one that made it.
          const list = await api.channelInteraction.GetChannels(x.spaceId, x.channelId);
          const fresh = Array.from(list).find((c) => c.channel.channelId === x.channelId)?.channel;
          if (fresh) await channelStore.trackChannel(fresh);
          else logger.warn("[EventStore] ChannelModified for a channel the server no longer lists", x.channelId);
        } catch (error) {
          logger.error("Error handling ChannelModified", error);
        }
      })();
    });

    bus.onServerEvent<ChannelModifiedV2>("ChannelModifiedV2", (x) => {
      void (async () => {
        try {
          await applyChannelPatch(x.spaceId, x.channelId, x.patch);
        } catch (error) {
          logger.error("Error handling ChannelModifiedV2", error);
        }
      })();
    });

    bus.onServerEvent<JoinedToChannelUser>("JoinedToChannelUser", (x) => {
      void (async () => {
        try {
          const channel = await db.channels.get(x.channelId);
          if (!channel) {
            logger.error("recollect channel required");
            return;
          }

          // Guest users are handled by LiveKit events, not server events
          if (isGuestUser(x.userId)) {
            logger.debug(`[EventStore] Ignoring JoinedToChannelUser for guest ${x.userId}`);
            return;
          }

          const success = await ensureUser(x.spaceId, x.userId);
          if (!success) {
            logger.error("Failed to ensure user", x.userId);
            return;
          }

          const user = await userStore.getUser(x.userId);
          if (user) {
            realtimeStore.addUserToChannel(x.channelId, x.userId, user);
          }
        } catch (error) {
          logger.error("Error handling JoinedToChannelUser", error);
        }
      })();
    });

    // Synchronous on purpose: the joiner's flags follow JoinedToChannelUser immediately, and the
    // store parks them until that handler has added the row.
    bus.onServerEvent<VoiceMemberStateChanged>("VoiceMemberStateChanged", (x) => {
      if (isGuestUser(x.userId)) return;
      realtimeStore.setUserVoiceState(x.channelId, x.userId, Number(x.state));
    });

    bus.onServerEvent<LeavedFromChannelUser>(
      "LeavedFromChannelUser",
      (x) => {
        void (async () => {
          try {
            const channel = await db.channels.get(x.channelId);
            if (!channel) {
              logger.error("recollect channel required");
              return;
            }

            // Guest users are handled by LiveKit events, not server events
            if (isGuestUser(x.userId)) {
              logger.debug(`[EventStore] Ignoring LeavedFromChannelUser for guest ${x.userId}`);
              return;
            }

            realtimeStore.removeUserFromChannel(x.channelId, x.userId);
          } catch (error) {
            logger.error("Error handling LeavedFromChannelUser", error);
          }
        })();
      }
    );

    bus.onServerEvent<JoinToServerUser>("JoinToServerUser", (x) => {
      void (async () => {
        try {
          const server = await db.servers.get(x.spaceId);
          if (!server) {
            logger.error("bug, JoinToServerUser cannot get server, missed cache?");
            return;
          }

          const existsUser = await db.users.get(x.userId);
          if (!existsUser) {
            const member = await api.serverInteraction.GetMember(x.spaceId, x.userId);
            await archetypeStore.trackMember(member.member);
            await db.servers.put(server);
            logger.info("Fetched member for server", x);
          }
        } catch (error) {
          logger.error("Error handling JoinToServerUser", error);
        }
      })();
    });

    bus.onServerEvent<UserUpdated>("UserUpdated", (x) => {
      userStore.trackUser(x.dto);
      // Keep the voice-channel member snapshots in sync — they don't read from the DB.
      realtimeStore.updateUserData(x.dto.userId, {
        avatarFileId: x.dto.avatarFileId,
        displayName: x.dto.displayName,
        username: x.dto.username,
      });
      if (x.dto.userId === me.me?.userId) {
        me.me.avatarFileId = x.dto.avatarFileId;
        me.me.displayName = x.dto.displayName;
        me.me.username = x.dto.username;
      }
    });

    bus.onServerEvent<UserChangedStatus>("UserChangedStatus", (x) => {
      void (async () => {
        try {
          await userStore.updateUserStatus(x.userId, x.status);
        } catch (error) {
          logger.error("Error handling UserChangedStatus", error);
        }
      })();
    });

    bus.onServerEvent<OnUserPresenceActivityChanged>(
      "OnUserPresenceActivityChanged",
      (x) => {
        void (async () => {
          try {
            await userStore.updateUserActivity(x.userId, x.presence);
          } catch (error) {
            logger.error("Error handling OnUserPresenceActivityChanged", error);
          }
        })();
      }
    );

    bus.onServerEvent<OnUserPresenceActivityRemoved>(
      "OnUserPresenceActivityRemoved",
      (x) => {
        void (async () => {
          try {
            await userStore.updateUserActivity(x.userId, undefined);
          } catch (error) {
            logger.error("Error handling OnUserPresenceActivityRemoved", error);
          }
        })();
      }
    );

    bus.onServerEvent<MessageSent>("MessageSent", (x) => {
      onNewMessageReceived.next(x.message);
    });

    bus.onServerEvent<MessageUpdated>("MessageUpdated", (x) => {
      onMessageUpdated.next(x.message);
    });

    bus.onServerEvent<MessageDeleted>("MessageDeleted", (x) => {
      onMessageDeleted.next(x);
    });

    bus.onServerEvent<MessagePublished>("MessagePublished", (x) => {
      onMessagePublished.next(x);
    });

    bus.onServerEvent<ArchetypeCreated>("ArchetypeCreated", (x) => {
      void archetypeStore.trackArchetype(x.data);
    });

    bus.onServerEvent<ArchetypeChanged>("ArchetypeChanged", (x) => {
      void archetypeStore.trackArchetype(x.data);
    });

    bus.onServerEvent<ArchetypeRemoved>("ArchetypeRemoved", (x) => {
      void archetypeStore.untrackArchetype(x.archetypeId);
    });

    // The whole hierarchy arrives at once because that is how the server writes it — ranks are
    // rewritten together so two people dragging cannot interleave.
    bus.onServerEvent<ArchetypesReordered>("ArchetypesReordered", (x) => {
      for (const archetype of x.data) void archetypeStore.trackArchetype(archetype);
    });

    bus.onServerEvent<RecordStarted>("RecordStarted", (x) => {
      realtimeStore.startRecording(x.channelId, x.byUserId);
    });

    bus.onServerEvent<RecordEnded>("RecordEnded", (x) => {
      realtimeStore.stopRecording(x.channelId);
    });

    bus.onServerEvent<ChannelGroupCreated>("ChannelGroupCreated", (x: ChannelGroupCreated) => {
      logger.info("ChannelGroupCreated", x);
      void (async () => {
        try {
          await db.channelGroups.put(x.data, x.data.groupId);
        } catch (error) {
          logger.error("Error handling ChannelGroupCreated", error);
        }
      })();
    });

    bus.onServerEvent<ChannelGroupModified>("ChannelGroupModified", (x: ChannelGroupModified) => {
      logger.info("ChannelGroupModified", x);
      void (async () => {
        try {
          await db.channelGroups.update(x.groupId, x.data);
        } catch (error) {
          logger.error("Error handling ChannelGroupModified", error);
        }
      })();
    });

    bus.onServerEvent<ChannelGroupRemoved>("ChannelGroupRemoved", (x: ChannelGroupRemoved) => {
      logger.info("ChannelGroupRemoved", x);
      void (async () => {
        try {
          await db.channelGroups.delete(x.groupId);
        } catch (error) {
          logger.error("Error handling ChannelGroupRemoved", error);
        }
      })();
    });

    bus.onServerEvent<ChannelGroupReordered>("ChannelGroupReordered", (x: ChannelGroupReordered) => {
      logger.info("ChannelGroupReordered", x);
      void (async () => {
        try {
          await db.channelGroups.update(x.groupId, { fractionalIndex: x.fractionalIndex });
        } catch (error) {
          logger.error("Error handling ChannelGroupReordered", error);
        }
      })();
    });

    bus.onServerEvent<ChannelReordered>("ChannelReordered", (x: ChannelReordered) => {
      logger.info("ChannelReordered", x);
      void (async () => {
        try {
          await db.channels.update(x.channelId, {
            fractionalIndex: x.fractionalIndex,
            groupId: x.targetGroupId,
          });
        } catch (error) {
          logger.error("Error handling ChannelReordered", error);
        }
      })();
    });

    bus.onServerEvent<SpaceDetailsUpdated>("SpaceDetailsUpdated", (x: SpaceDetailsUpdated) => {
      logger.info("SpaceDetailsUpdated", x);
      void (async () => {
        try {
          // Update server details in DB
          await db.servers.update(x.spaceId, x.details);
          logger.info("Updated space details in DB", x.spaceId, x.details);
        } catch (error) {
          logger.error("Error handling SpaceDetailsUpdated", error);
        }
      })();
    });

    // Delivered to every member, not just the owner. The grace period only helps the people living
    // in the space if they are told it started.
    bus.onServerEvent<SpaceDeletionScheduled>("SpaceDeletionScheduled", (x) => {
      spaceStore.setDeletionState(x.spaceId, x.state);
    });

    bus.onServerEvent<SpaceDeletionCancelled>("SpaceDeletionCancelled", (x) => {
      spaceStore.setDeletionState(x.spaceId, null);
    });

    bus.onServerEvent<SpaceBoostUpdated>("SpaceBoostUpdated", (x: SpaceBoostUpdated) => {
      if (!featureFlags.boostsActive) return;
      logger.info("SpaceBoostUpdated", x);
      void (async () => {
        try {
          await db.servers.update(x.spaceId, {
            boostCount: x.boostCount,
            boostLevel: x.boostLevel,
          });
          logger.info("Updated space boost in DB", x.spaceId, x.boostCount, x.boostLevel);
        } catch (error) {
          logger.error("Error handling SpaceBoostUpdated", error);
        }
      })();
    });

    bus.onServerEvent<ReactionAdded>("ReactionAdded", (x) => {
      onReactionAdded.next(x);
    });

    bus.onServerEvent<ReactionRemoved>("ReactionRemoved", (x) => {
      onReactionRemoved.next(x);
    });

    bus.onServerEvent<SpaceExpressionsChanged>("SpaceExpressionsChanged", (x) => {
      try {
        useExpressionsStore().applyChange(x);
      } catch (error) {
        logger.error("Error handling SpaceExpressionsChanged", error);
      }
    });
  };

  return {
    onNewMessageReceived,
    onMessageUpdated,
    onMessageDeleted,
    onMessagePublished,
    onReactionAdded,
    onReactionRemoved,
    subscribeToEvents,
    isGuestUser,
  };
});
