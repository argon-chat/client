<template>
    <template v-if="!isLoading && user && userProfile">
        <Transition name="profile-reveal" appear>
        <div
            class="popover-inner"
            :style="[cardGlowStyle, cosmeticFit.style]"
            :data-framed="framedSides"
        >
            <!-- Three-dot menu -->
            <div class="popover-menu-anchor">
                <DropdownMenu v-model:open="menuOpen">
                    <DropdownMenuTrigger as-child>
                        <button class="popover-menu-btn icon-motion icon-motion--pop" :class="{ 'menu-is-open': menuOpen }">
                            <EllipsisVertical :size="14" />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" side="bottom" :side-offset="4">
                        <template v-if="!isOwnProfile">
                            <DropdownMenuItem class="text-destructive focus:text-destructive" @click="onBlock">
                                <Ban :size="14" class="mr-2" />
                                {{ t('block_user') }}
                            </DropdownMenuItem>
                            <DropdownMenuItem class="text-destructive focus:text-destructive" @click="onReport">
                                <Flag :size="14" class="mr-2" />
                                {{ t('report_user_profile') }}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                        </template>
                        <DropdownMenuItem @click="onCopyUserId">
                            <Copy :size="14" class="mr-2" />
                            {{ t('copy_user_id') }}
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            </div>

            <!-- Full-bleed background (extends behind everything) -->
            <div class="card-bg">
                <div v-if="hasColors" class="card-bg-media" :style="gradientStyle" />
                <div v-else class="card-bg-media card-bg-default" />
            </div>

            <!--
              Over everything on the card: the frame around it. Outside the background wrapper on
              purpose — that one is under the card's own contents, and a frame's whole point is that
              it is not.
            -->
            <CosmeticSurface
                surface="profileCard"
                :profile="wornProfile"
                :primitives="OVERLAY_PRIMITIVES"
            />

            <!-- Empty hero zone to reserve space for the background -->
            <div class="hero-spacer"></div>

            <!-- Glass content area (overlaps bg via negative margin) -->
            <div class="glass-zone">
                <!-- Frosted glass transition band -->
                <div class="glass-frost"></div>

                <!-- Shine line at the glass edge -->
                <div class="glass-shine" :style="glassShineTint"></div>

                <div class="glass-body" :style="glassTintStyle">
                    <!-- Avatar overlapping into the background -->
                    <div class="profile-header">
                        <div class="avatar-anchor">
                            <div class="hero-avatar" :style="avatarRingStyle">
                                <ArgonAvatar :fallback="user.displayName"
                                    :file-id="user.avatarFileId"
                                    :user-id="props.userId"
                                    :overridedSize="80" :profile="wornProfile" />
                                <StatusDot :status="user.status" :size="18" class="status-dot-pos" />
                            </div>
                        </div>
                        <div class="hero-info">
                            <div class="hero-name-row">
                                <CosmeticNickname
                                    class="hero-display-name"
                                    :profile="wornProfile"
                                    surface="profileCard"
                                    :fallback-color="nameAccentColor"
                                >{{ user.displayName }}</CosmeticNickname>
                                <BotTag :flags="user.flags" />
                            </div>
                            <div class="hero-username-row">
                                <span class="hero-username">@{{ user.username }}</span>
                                <TooltipProvider :delayDuration="300" :ignoreNonKeyboardFocus="true"
                                    v-if="features.ultimaActive && user && (user.flags & UserFlag.PREMIUM) !== 0">
                                    <Tooltip>
                                        <TooltipTrigger>
                                            <IconDiamondFilled class="badge-icon text-violet-400" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>Argon Ultima</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </TooltipProvider>
                                <TooltipProvider :delayDuration="300" :ignoreNonKeyboardFocus="true"
                                    v-if="userProfile.badges.find(q => q == 'owner')">
                                    <Tooltip>
                                        <TooltipTrigger>
                                            <CrownIcon class="badge-icon fill-blue-400 text-yellow-400" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>Space Owner</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </TooltipProvider>
                                <TooltipProvider :delayDuration="300" :ignoreNonKeyboardFocus="true"
                                    v-if="userProfile.badges.find(q => q == 'staff')">
                                    <Tooltip>
                                        <TooltipTrigger>
                                            <IconCat class="badge-icon fill-purple-400" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>Argon Staff</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </TooltipProvider>
                                <TooltipProvider :delayDuration="300" :ignoreNonKeyboardFocus="true"
                                    v-if="userProfile.badges.find(q => q == 'contributor')">
                                    <Tooltip>
                                        <TooltipTrigger>
                                            <IconCpu class="badge-icon fill-yellow-400" />
                                        </TooltipTrigger>
                                        <TooltipContent>
                                            <p>Argon Contributor</p>
                                        </TooltipContent>
                                    </Tooltip>
                                </TooltipProvider>
                            </div>
                            <!-- Status / Activity -->
                            <div class="hero-status">
                                <span v-if="user.activity" class="hero-activity">
                                    <component :is="getActivityIcon(user.activity.kind)" class="activity-icon" :class="getActivityColor(user.activity.kind)" />
                                    <span class="activity-text-wrapper" ref="activityWrapperEl">
                                        <span class="activity-text-track" :class="{ 'activity-marquee': isActivityOverflowing }" :style="marqueeVars">
                                            <span ref="activityTextEl">{{ user.activity.titleName }}</span>
                                            <span v-if="isActivityOverflowing" class="activity-text-sep"></span>
                                            <span v-if="isActivityOverflowing">{{ user.activity.titleName }}</span>
                                        </span>
                                    </span>
                                </span>
                                <span v-else class="hero-presence" :class="presenceClass">
                                    {{ statusText }}
                                </span>
                            </div>
                        </div>
                    </div>

                    <!-- What Spotify says is playing: art, progress, open and listen along. -->
                    <SpotifyActivityCard v-if="liveActivity?.spotify" :track="liveActivity.spotify" :host-user-id="props.userId"
                        class="activity-card" />

                    <!-- A Twitch stream: the activity line says what, this says where. -->
                    <button v-else-if="liveActivity?.source === ActivitySource.TWITCH && liveActivity.url" type="button"
                        class="twitch-watch" data-testid="twitch-watch" @click="openExternalUrl(liveActivity.url!)">
                        <IconBrandTwitch class="w-4 h-4" />
                        <span>{{ t("twitch_watch") }}</span>
                    </button>

                    <!-- Custom status -->
                    <div v-if="hasStatus" class="custom-status" data-testid="profile-custom-status">
                        <StatusEmoji :profile="userProfile" :size="18" animate-on="always" />
                        <span v-if="userProfile.customStatus" class="custom-status-text">{{ userProfile.customStatus }}</span>
                    </div>

                    <Separator v-if="hasStatus" class="section-sep" />

                <!-- Roles -->
                <div v-if="resolvedRoles.length > 0" class="roles-section">
                    <div class="section-label">{{ t('roles') }}</div>
                    <div class="roles-list">
                        <span v-for="role in resolvedRoles" :key="role.id" class="role-chip"
                            :style="{ '--role-color': formatColour(role.colour) }">
                            <span class="role-dot" :style="{ background: formatColour(role.colour) }"></span>
                            {{ role.name }}
                        </span>
                    </div>

                </div>

                <!-- Member since -->
                <div v-if="memberJoinedAt" class="member-since">
                    <div class="section-label">{{ t('member_since') }}</div>
                    <div class="member-since-date">{{ formatDate(memberJoinedAt) }}</div>
                </div>

                <!-- Bio -->
                <div v-if="userProfile.bio" class="bio-block">
                    {{ userProfile.bio }}
                </div>

                <!-- Linked accounts the owner shows to this reader. -->
                <ProfileConnections v-if="profileConnections.length > 0" :connections="profileConnections"
                    class="connections-block" />
                </div><!-- .glass-body -->
            </div><!-- .glass-zone -->
        </div>
        </Transition>
    </template>
    <template v-else>
        <div class="loading-skeleton">
            <div class="skeleton-hero"></div>
            <div class="skeleton-content">
                <div class="skeleton-line skeleton-line--name"></div>
                <div class="skeleton-line skeleton-line--tag"></div>
                <div class="skeleton-line skeleton-line--bio"></div>
            </div>
        </div>
    </template>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import ArgonAvatar from "./../ArgonAvatar.vue";
import StatusDot from "./../StatusDot.vue";
import BotTag from "@/components/shared/BotTag.vue";
import { CrownIcon, Gamepad2, Headphones, Monitor, Radio, EllipsisVertical, Ban, Flag, Copy } from "lucide-vue-next";
import { IconDiamondFilled } from "@tabler/icons-vue";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@argon/ui/tooltip";
import { Separator } from "@argon/ui/separator";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@argon/ui/dropdown-menu";
import { usePoolStore } from "@/store/data/poolStore";
import { useProfileCacheStore } from "@/store/data/profileCacheStore";
import { db, type RealtimeUser } from "@/store/db/dexie";
import { useMe } from "@/store/auth/meStore";
import { useLocale } from "@/store/system/localeStore";
import { useFeatureFlags } from "@/store/features/featureFlagsStore";
import { persistedValue } from "@argon/storage";
import IconCat from "@argon/assets/icons/icon_cat.svg";
import IconCpu from "@argon/assets/icons/icon_gpu_04.svg";
import { ActivityPresenceKind, ActivitySource, UserFlag, UserStatus, type ArgonUserProfile, type Archetype, type ProfileConnection, type UserActivityPresence } from "@argon/glue";
import { IconBrandTwitch } from "@tabler/icons-vue";
import { liveQuery } from "dexie";
import SpotifyActivityCard from "@/components/connections/SpotifyActivityCard.vue";
import ProfileConnections from "@/components/connections/ProfileConnections.vue";
import { useConnectionsStore } from "@/store/features/connectionsStore";
import { openExternalUrl } from "@/lib/linkPreview/openExternal";
import { Guid } from "@argon-chat/ion.webcore";
import { argbToRgba, shadeArgb } from "@/lib/profileCustomization";
import { useCosmeticFit } from "@/composables/useCosmeticFit";
import { useWornProfile } from "@/composables/useWornProfile";
import CosmeticNickname from "@/cosmetics/CosmeticNickname.vue";
import CosmeticSurface from "@/cosmetics/CosmeticSurface.vue";
import type { RenderPrimitive } from "@/cosmetics/types";
import { hasCustomStatus } from "@/lib/statusIcon";
import StatusEmoji from "@/components/expressions/StatusEmoji.vue";

const isLoading = ref(true);
const pool = usePoolStore();
const profileCache = useProfileCacheStore();

const userProfile = ref(null as null | ArgonUserProfile);
const user = ref(undefined as undefined | RealtimeUser);

// The activity, live: a track changes and a stream goes offline while the card is open. The rest
// of the user record is read once, as before.
const liveActivity = ref<UserActivityPresence | null>(null);

// Linked accounts: carried by a profile read on its own, absent from the member list's batch,
// in which case they are asked for when the card opens.
const profileConnections = ref<ProfileConnection[]>([]);
const resolvedRoles = ref<Archetype[]>([]);
const memberJoinedAt = ref<Date | null>(null);
const allSpaceRoles = ref<Archetype[]>([]);
const activityTextEl = ref<HTMLElement | null>(null);
const activityWrapperEl = ref<HTMLElement | null>(null);
const isActivityOverflowing = ref(false);
const marqueeOffset = ref(0);
const menuOpen = ref(false);

const marqueeVars = computed(() => {
  if (!isActivityOverflowing.value) return {};
  return { '--marquee-offset': `-${marqueeOffset.value}px` };
});



const currentTheme = persistedValue<string>("appearance.theme", "dark");
const isLightTheme = computed(() => currentTheme.value === "light");

// ── Profile customization computeds ──

const hasColors = computed(() =>
  userProfile.value?.primaryColor != null || userProfile.value?.accentColor != null
);

const hasStatus = computed(() => hasCustomStatus(userProfile.value));

const gradientStyle = computed(() => {
  const primary = userProfile.value?.primaryColor
    ? argbToRgba(userProfile.value.primaryColor)
    : "hsl(var(--muted))";
  const accent = userProfile.value?.accentColor
    ? argbToRgba(userProfile.value.accentColor)
    : primary;
  return { background: `linear-gradient(135deg, ${primary}, ${accent})` };
});

// Glass area tint from primaryColor
const glassTintStyle = computed(() => {
  if (isLightTheme.value) return {};
  if (!userProfile.value?.primaryColor) return {};
  const color = argbToRgba(userProfile.value.primaryColor);
  return { background: `linear-gradient(180deg, ${color.replace(/[\d.]+\)$/, "0.10)")}, transparent 60%)` };
});

// Glass shine line color tint
const glassShineTint = computed(() => {
  if (!userProfile.value?.accentColor) return {};
  const accent = argbToRgba(userProfile.value.accentColor);
  const opacity = isLightTheme.value ? "0.4)" : "0.3)";
  return { background: `linear-gradient(90deg, transparent, ${accent.replace(/[\d.]+\)$/, opacity)}, transparent)` };
});

// Accent ring on the card border. Inset only: the portal box used to clip every outer layer away,
// and now that it lets a frame overhang, an outer glow would spill round the card instead.
const cardGlowStyle = computed(() => {
  if (!userProfile.value?.accentColor) return {};
  const accent = argbToRgba(userProfile.value.accentColor);
  if (isLightTheme.value) {
    const border = accent.replace(/[\d.]+\)$/, "0.3)");
    return { boxShadow: `inset 0 0 0 1px ${border}` };
  }
  const innerBorder = accent.replace(/[\d.]+\)$/, "0.2)");
  return {
    boxShadow: `inset 0 0 0 1px ${innerBorder}`,
  };
});

// Avatar ring with accent — add a glow
const avatarRingStyle = computed(() => {
  if (!userProfile.value?.accentColor) return {};
  const accent = argbToRgba(userProfile.value.accentColor);
  if (isLightTheme.value) {
    const glow = accent.replace(/[\d.]+\)$/, "0.25)");
    return { borderColor: accent, boxShadow: `0 0 8px ${glow}` };
  }
  const glow = accent.replace(/[\d.]+\)$/, "0.4)");
  return {
    borderColor: accent,
    boxShadow: `0 0 12px ${glow}`,
  };
});

/** The colour this card would paint the name in, handed to whatever is worn as its fallback. */
const nameAccentColor = computed(() => {
  const accent = userProfile.value?.accentColor;

  if (!accent) {
    return undefined;
  }

  // Darkened for readability on white.
  return argbToRgba(isLightTheme.value ? shadeArgb(accent, 0.3) : accent);
});

// Status text + class
const statusText = computed(() => {
  if (!user.value) return "";
  switch (user.value.status) {
    case UserStatus.Online: return t("status_online");
    case UserStatus.Away: return t("status_away");
    case UserStatus.Snooze: return t("status_snooze");
    case UserStatus.DoNotDisturb: return t("status_dnd");
    case UserStatus.TouchGrass: return t("status_touch_grass");
    case UserStatus.Offline: return t("status_offline");
    default: return t("status_online");
  }
});

const presenceClass = computed(() => {
  if (!user.value) return "";
  switch (user.value.status) {
    case UserStatus.Online: return "presence-online";
    case UserStatus.Away: return "presence-away";
    case UserStatus.Snooze: return "presence-snooze";
    case UserStatus.DoNotDisturb: return "presence-dnd";
    case UserStatus.Offline: return "presence-offline";
    default: return "presence-online";
  }
});

// ── Props ──

const props = withDefaults(
  defineProps<{
    userId: Guid;
  }>(),
  {},
);

const emit = defineEmits<{
  (e: "close:pressed"): void;
  (e: "report", userId: Guid): void;
}>();

const { t } = useLocale();
const features = useFeatureFlags();

watch([() => features.connectionsActive, user], ([enabled, member], _, onCleanup) => {
  liveActivity.value = enabled ? member?.activity ?? null : null;
  if (!enabled || !member) return;

  const sub = liveQuery(() => db.users.get(member.userId)).subscribe({
    next: (row) => (liveActivity.value = row?.activity ?? null),
    error: () => {},
  });
  onCleanup(() => sub.unsubscribe());
});

watch([() => features.connectionsActive, userProfile], async ([enabled, profile], _, onCleanup) => {
  profileConnections.value = enabled ? profile?.connections ?? [] : [];
  if (!enabled || !profile || profile.connections != null) return;

  let current = true;
  onCleanup(() => { current = false; });
  const list = await useConnectionsStore().connectionsOf(props.userId);
  if (current) profileConnections.value = list;
});

const getActivityIcon = (activityKind: ActivityPresenceKind) => {
  switch (activityKind) {
    case ActivityPresenceKind.GAME: return Gamepad2;
    case ActivityPresenceKind.LISTEN: return Headphones;
    case ActivityPresenceKind.SOFTWARE: return Monitor;
    case ActivityPresenceKind.STREAMING: return Radio;
    default: return Monitor;
  }
};

const getActivityColor = (activityKind: ActivityPresenceKind) => {
  switch (activityKind) {
    case ActivityPresenceKind.GAME: return 'activity-game';
    case ActivityPresenceKind.LISTEN: return 'activity-listen';
    case ActivityPresenceKind.SOFTWARE: return 'activity-software';
    case ActivityPresenceKind.STREAMING: return 'activity-streaming';
    default: return '';
  }
};

const getLuminance = (r: number, g: number, b: number) => {
  const [rs, gs, bs] = [r, g, b].map(c => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
};

const formatColour = (argb: number) => {
  const a = ((argb >> 24) & 0xff) / 255;
  let r = (argb >> 16) & 0xff;
  let g = (argb >> 8) & 0xff;
  let b = argb & 0xff;
  const luminance = getLuminance(r, g, b);
  if (isLightTheme.value) {
    if (luminance > 0.5) {
      const factor = 0.6;
      r = Math.round(r * factor);
      g = Math.round(g * factor);
      b = Math.round(b * factor);
    }
  } else {
    if (luminance < 0.1) {
      const factor = 2;
      r = Math.min(255, Math.round(r * factor + 50));
      g = Math.min(255, Math.round(g * factor + 50));
      b = Math.min(255, Math.round(b * factor + 50));
    }
  }
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
};

const formatDate = (date: Date) => {
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const me = useMe();
const isOwnProfile = computed(() => me.me?.userId === props.userId);

/**
 * Mounted beside the card's own contents rather than inside them: a frame is a set of pieces
 * arranged against the card's edges, some of which hang outside it.
 */
const OVERLAY_PRIMITIVES: readonly RenderPrimitive[] = ["frameAssembly"];

/** One's own card follows an equip at once; anybody else's is the profile this card read. */
const wornProfile = useWornProfile(() => props.userId, userProfile);

/**
 * The room a worn frame asks the card to leave it, as custom properties the layout below adds to
 * what it already had. Empty numbers when nothing is worn, so the card is unchanged.
 */
const cosmeticFit = useCosmeticFit(wornProfile, "profileCard");

/** The edges a worn frame has taken over, as a word list the portal's border reads side by side. */
const framedSides = computed(() => {
  const covered = cosmeticFit.value.covered;
  const sides: string[] = [];

  for (const side of ["top", "right", "bottom", "left"] as const) {
    if (covered[side]) {
      sides.push(side);
    }
  }

  return sides.length > 0 ? sides.join(" ") : null;
});

// A popover that is closed before its profile arrives gives the slot back to the member list.
const profileRequest = new AbortController();
onUnmounted(() => profileRequest.abort());

onMounted(async () => {
  // No space to scope against on the friends screen or in a direct chat — the store falls back to
  // the space-less lookup rather than handing the transport a null id.
  let profile: ArgonUserProfile;
  try {
    profile = await profileCache.getProfile(pool.selectedServer, props.userId, {
      signal: profileRequest.signal,
    });
  } catch {
    // Closed before the profile landed, or it could not be read — either way there is no card to
    // fill in and the skeleton stands.
    return;
  }

  userProfile.value = profile;
  userProfile.value.badges.push(
    ...(await pool.generateBadgesByArchetypes(userProfile.value.archetypes)),
  );
  user.value = await pool.getUser(props.userId);

  // Resolve archetype details for role chips
  if (userProfile.value.archetypes?.length > 0) {
    const archetypeIds = userProfile.value.archetypes.map(a => a.archetypeId);
    const archetypes = await db.archetypes
      .where("id")
      .anyOf(archetypeIds)
      .filter(a => !a.isHidden && !a.isDefault)
      .toArray();
    resolvedRoles.value = archetypes;
  }

  // Load all roles for this space (for add role picker)
  if (pool.selectedServer) {
    allSpaceRoles.value = await db.archetypes
      .where("spaceId")
      .equals(pool.selectedServer)
      .toArray();
  }

  // Fetch member join date
  if (pool.selectedServer) {
    const member = await db.members
      .where("[userId+spaceId]")
      .equals([props.userId, pool.selectedServer])
      .first();
    if (member?.joinedAt) {
      // Read straight off the entity: the row comes from Dexie, whose reading hook has already put
      // IonDateTime's prototype back. The old `?.date` sniff was for the previous glue's shape.
      memberJoinedAt.value = member.joinedAt.toDate();
    }
  }

  isLoading.value = false;

  await nextTick();
  checkActivityOverflow();
});

function checkActivityOverflow() {
  const el = activityTextEl.value;
  const wrapper = activityWrapperEl.value;
  if (!el || !wrapper) return;
  const textW = el.scrollWidth;
  const wrapperW = wrapper.clientWidth;
  isActivityOverflowing.value = textW > wrapperW;
  if (isActivityOverflowing.value) {
    // offset = full text width + separator gap
    marqueeOffset.value = textW + 32;
  }
}

function onBlock() {
  // TODO: call block API when available
}

function onReport() {
  menuOpen.value = false;
  emit('report', props.userId);
}

function onCopyUserId() {
  navigator.clipboard.writeText(props.userId);
}

</script>

<style lang="css" scoped>
/* Content reveal transition */
.profile-reveal-enter-active {
  transition: opacity 0.25s ease, transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.profile-reveal-enter-from {
  opacity: 0;
  transform: scale(0.96) translateY(6px);
}

/*
 * Not clipped, which is what lets a frame hang a piece over the card's edge.
 *
 * The clip used to live here and did two jobs at once: it rounded the full-bleed background and it
 * fenced everything in. Only the first was ever wanted, so it moved down to the two things that
 * actually paint into the corners — the background and the glass — and a frame is now free to draw
 * outside. Nothing else on the card reaches past its own box, so nothing else notices.
 */
.popover-inner {
  position: relative;
  border-radius: 16px;
  overflow: visible;
  transition: box-shadow 0.3s ease;
  background: hsl(var(--card));
}

/* ── Full-bleed background ── */
.card-bg {
  position: absolute;
  inset: 0;
  z-index: 0;

  /* Its own clip now rounds it, rather than the card's doing it from outside. */
  border-radius: inherit;
  overflow: hidden;
}

.card-bg-media {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.card-bg-default {
  background: linear-gradient(160deg, hsl(var(--muted) / 0.5) 0%, hsl(var(--card)) 100%);
}

/* ── Hero spacer — reserves space for the visible background ── */
.hero-spacer {
  position: relative;

  /* Grows by whatever a worn frame asks for, so an avatar does not end up under a branch. Nothing
     worn, nothing asked for, and this is the 100px it has always been. */
  height: calc(100px + var(--cosmetic-inset-top, 0px));
  z-index: 1;
}

/* Three-dot menu anchor */
.popover-menu-anchor {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 10;
}

/* Three-dot menu button */
.popover-menu-btn {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: hsl(var(--background) / 0.25);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  color: hsl(var(--foreground) / 0.7);
  border: none;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.2s ease, background 0.15s ease, color 0.15s ease;
}

.popover-inner:hover .popover-menu-btn,
.popover-menu-btn.menu-is-open {
  opacity: 0.6;
}

.popover-menu-btn:hover,
.popover-menu-btn.menu-is-open:hover {
  opacity: 1 !important;
  background: hsl(var(--background) / 0.4);
  color: hsl(var(--foreground) / 0.95);
}

/* ── Glass zone (frost + shine + body) ── */
.glass-zone {
  position: relative;
  z-index: 2;

  /* Handed down to the glass body, the one thing that paints into the bottom corners. Not a clip:
     the avatar is lifted out of this zone into the hero, and a clip here cut its top off flat. */
  border-bottom-left-radius: inherit;
  border-bottom-right-radius: inherit;
}

/* Frosted glass transition band */
.glass-frost {
  height: 28px;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  background: linear-gradient(
    to bottom,
    hsl(var(--card) / 0) 0%,
    hsl(var(--card) / 0.35) 40%,
    hsl(var(--card) / 0.7) 100%
  );
  mask-image: linear-gradient(to bottom, transparent 0%, black 100%);
  -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 100%);
}

/* Shine/accent line at glass edge */
.glass-shine {
  height: 1px;
  background: linear-gradient(90deg, transparent, hsl(var(--foreground) / 0.08), transparent);
}

/* Main glass body */
.glass-body {
  background: hsl(var(--card) / 0.92);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);

  /* Rounds its own background and blur into the card's corners, which a clip used to do. */
  border-bottom-left-radius: inherit;
  border-bottom-right-radius: inherit;

  /* Added to the padding rather than replacing it: a card with nothing worn is the card it was. */
  padding:
    0
    calc(16px + var(--cosmetic-inset-right, 0px))
    calc(16px + var(--cosmetic-inset-bottom, 0px))
    calc(16px + var(--cosmetic-inset-left, 0px));
}

/* ── Profile header: overlapping avatar + name ── */
.profile-header {
  display: flex;
  align-items: flex-end;
  gap: 14px;
  margin-bottom: 12px;
}

.avatar-anchor {
  flex-shrink: 0;
  margin-top: -44px;  /* overlap into background */
}

.hero-avatar {
  position: relative;
  border-radius: 50%;
  padding: 3px;
  border: 3px solid hsl(var(--card) / var(--card-alpha));
  background: hsl(var(--card) / 0.6);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow: 0 4px 16px hsl(var(--background) / 0.4);
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
  line-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.status-dot-pos {
  position: absolute;
  bottom: 2px;
  right: 2px;
}

.hero-info {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding-bottom: 2px;
}

.hero-name-row {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.hero-display-name {
  font-size: 1.1rem;
  font-weight: 700;
  color: hsl(var(--foreground));
  transition: color 0.3s ease;
  white-space: nowrap;

  /* Clip, not hidden: a worn glow may then spill past the box by the room the name style leaves it.
     Clip is no scroll container, which is what let the name shrink before; hence the min-width. */
  overflow: clip;
  min-width: 0;
  text-overflow: ellipsis;
}

.badge-icon {
  width: 14px;
  height: 14px;
  vertical-align: middle;
  filter: drop-shadow(0 1px 2px hsl(var(--background) / 0.3));
}

.hero-username-row {
  display: flex;
  align-items: center;
  gap: 4px;
}

.hero-username {
  font-size: 0.72rem;
  color: hsl(var(--foreground) / 0.5);
}

.hero-status {
  font-size: 0.75rem;
  line-height: 1.3;
}

.hero-activity {
  display: flex;
  align-items: center;
  gap: 4px;
  color: hsl(var(--foreground) / 0.8);
  min-width: 0;
  overflow: hidden;
}

.activity-text-wrapper {
  overflow: hidden;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
  mask-image: linear-gradient(to right, black 0%, black 90%, transparent 100%);
  -webkit-mask-image: linear-gradient(to right, black 0%, black 90%, transparent 100%);
}

.activity-text-track {
  display: inline-flex;
  white-space: nowrap;
  font-weight: 500;
}

.activity-text-sep {
  display: inline-block;
  width: 32px;
  flex-shrink: 0;
}

.activity-marquee {
  animation: activity-scroll 10s linear infinite;
  animation-delay: 1.5s;
}

@keyframes activity-scroll {
  0%   { transform: translateX(0); }
  5%   { transform: translateX(0); }
  95%  { transform: translateX(var(--marquee-offset)); }
  100% { transform: translateX(var(--marquee-offset)); }
}

.activity-icon {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
  position: relative;
  top: -1px;
}

.activity-game { color: #22d3ee; }
.activity-listen { color: #4ade80; }
.activity-software { color: #fb923c; }
.activity-streaming { color: #a78bfa; }

.hero-presence {
  font-weight: 600;
}
.presence-online { color: #4ade80; }
.presence-away { color: #fbbf24; }
.presence-snooze { color: #60a5fa; }
.presence-dnd { color: #f87171; }
.presence-offline { color: #9ca3af; }

/* ── Content sections ── */

/* Staggered section animation */
.glass-body > :not(.profile-header) {
  animation: section-fade-in 0.3s ease both;
}
.glass-body > :nth-child(2) { animation-delay: 0.04s; }
.glass-body > :nth-child(3) { animation-delay: 0.08s; }
.glass-body > :nth-child(4) { animation-delay: 0.12s; }
.glass-body > :nth-child(5) { animation-delay: 0.16s; }
.glass-body > :nth-child(6) { animation-delay: 0.20s; }
.glass-body > :nth-child(7) { animation-delay: 0.24s; }

@keyframes section-fade-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

/* Custom status */
.custom-status {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 4px;
  font-size: 0.78rem;
  color: hsl(var(--foreground) / 0.65);
  font-style: italic;
}

.custom-status-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Section separator */
.section-sep {
  margin: 8px 0;
  opacity: 0.25;
}

/* Roles */
.roles-section {
  margin-bottom: 10px;
}

.section-label {
  font-size: 0.68rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: hsl(var(--muted-foreground));
  margin-bottom: 6px;
}

.roles-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.role-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 6px;
  font-size: 0.72rem;
  font-weight: 500;
  color: hsl(var(--foreground) / 0.9);
  background: hsl(var(--background) / 0.45);
  border: 1px solid hsl(var(--border) / 0.3);
}

.role-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}


/* Member since */
.member-since {
  margin-bottom: 10px;
}

.member-since-date {
  font-size: 0.78rem;
  color: hsl(var(--foreground) / 0.8);
}

.bio-block {
  font-size: 0.82rem;
  color: hsl(var(--foreground) / 0.85);
  background: hsl(var(--background) / 0.3);
  padding: 8px 12px;
  border-radius: 10px;
  line-height: 1.45;
  border: 1px solid hsl(var(--border) / 0.15);
}

.activity-card {
  margin-top: 4px;
}

.connections-block {
  margin-top: 4px;
}

.twitch-watch {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 600;
  color: #fff;
  background: #9146ff;
}

.twitch-watch:hover {
  background: #a970ff;
}

/* Loading skeleton */
.loading-skeleton {
  width: 100%;
  min-height: 18rem;
  overflow: hidden;
  border-radius: 16px;
  background: hsl(var(--card));
}

.skeleton-hero {
  height: 100px;
  background: hsl(var(--muted) / 0.3);
  animation: pulse 1.5s ease-in-out infinite;
}

.skeleton-content {
  padding: 16px;
}

.skeleton-line {
  height: 12px;
  border-radius: 6px;
  background: hsl(var(--muted) / 0.25);
  margin-bottom: 10px;
  animation: pulse 1.5s ease-in-out infinite;
}

.skeleton-line--name { width: 55%; height: 16px; }
.skeleton-line--tag { width: 30%; }
.skeleton-line--bio { width: 85%; animation-delay: 0.2s; }

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

/* ── Light theme overrides ── */
:root:not(.dark) .card-bg-default {
  background: linear-gradient(160deg, hsl(var(--muted)) 0%, hsl(var(--border)) 100%);
}

:root:not(.dark) .glass-frost {
  display: none;
}

:root:not(.dark) .glass-shine {
  display: none;
}

:root:not(.dark) .glass-body {
  background: hsl(var(--card));
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

:root:not(.dark) .hero-avatar {
  border-color: hsl(var(--card));
  box-shadow: 0 2px 10px hsl(var(--foreground) / 0.12);
}

:root:not(.dark) .role-chip {
  background: hsl(var(--muted));
  border-color: hsl(var(--border));
}

:root:not(.dark) .bio-block {
  background: hsl(var(--muted) / 0.5);
  border-color: hsl(var(--border) / 0.6);
}

:root:not(.dark) .loading-skeleton {
  box-shadow: 0 2px 16px hsl(var(--foreground) / 0.06);
}
</style>

<style lang="css">
/* Override radix popover animation for profile popovers */
.profile-popover[data-state="open"] {
  animation-duration: 0.28s !important;
  animation-timing-function: cubic-bezier(0.34, 1.56, 0.64, 1) !important;
}
.profile-popover[data-state="closed"] {
  animation-duration: 0.15s !important;
  animation-timing-function: ease-in !important;
}

/*
 * A framed card's hairline belongs to the frame now, on the sides the frame covers.
 *
 * The line is drawn by the portal box around the card, not by the card, so no custom property set
 * inside can reach it — hence a selector that looks down instead. Art has gaps in it, and a popover
 * that went on drawing its own border put a thin rule through every space between the thorns; a
 * band along the top alone leaves the other three edges where they were, as the preview does.
 */
.profile-popover:has(.popover-inner[data-framed~="top"]) {
  border-top-color: transparent;
}

.profile-popover:has(.popover-inner[data-framed~="right"]) {
  border-right-color: transparent;
}

.profile-popover:has(.popover-inner[data-framed~="bottom"]) {
  border-bottom-color: transparent;
}

.profile-popover:has(.popover-inner[data-framed~="left"]) {
  border-left-color: transparent;
}
</style>
