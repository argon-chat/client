import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";
import { logger } from "@argon/core";
import type { IonPartial } from "@argon-chat/ion.webcore";
import {
  BeginConnectError,
  CompleteConnectError,
  ConnectionError,
  ConnectReturnKind,
  ListenAlongEndReason,
  ListenAlongError,
  type ConnectionOptions,
  type ConnectionProvider,
  type ConnectionProviderInfo,
  type ListenAlongChanged,
  type ListenAlongEnded,
  type ListenAlongState,
  type ProfileConnection,
  type UserConnection,
  type UserConnectionsUpdated,
} from "@argon/glue";
import { isDesktop } from "@/lib/platform";
import { useApi } from "@/store/system/apiStore";
import { useFeatureFlags } from "@/store/features/featureFlagsStore";
import { useBus } from "@/store/realtime/busStore";
import { onSessionReset } from "@/store/system/sessionLifecycle";
import { useLocale } from "@/store/system/localeStore";
import { useToast } from "@argon/ui/toast";
import { openExternalUrl } from "@/lib/linkPreview/openExternal";
import { providerMeta, sortByProvider } from "@/lib/connections/providers";

/** The translation key for a listen-along refusal. */
export const LISTEN_ALONG_ERROR_KEYS: Record<ListenAlongError, string> = {
  [ListenAlongError.NONE]: "listen_along_error_unknown",
  [ListenAlongError.SPOTIFY_NOT_LINKED]: "listen_along_error_not_linked",
  [ListenAlongError.PREMIUM_REQUIRED]: "listen_along_error_premium",
  [ListenAlongError.SCOPE_MISSING]: "listen_along_error_scope",
  [ListenAlongError.NO_ACTIVE_DEVICE]: "listen_along_error_no_device",
  [ListenAlongError.HOST_NOT_PLAYING]: "listen_along_error_host_not_playing",
  [ListenAlongError.HOST_DISALLOWS]: "listen_along_error_host_disallows",
  [ListenAlongError.NOT_VISIBLE]: "listen_along_error_not_visible",
  [ListenAlongError.ALREADY_LISTENING]: "listen_along_error_already",
  [ListenAlongError.FULL]: "listen_along_error_full",
  [ListenAlongError.RATE_LIMITED]: "listen_along_error_rate_limited",
  [ListenAlongError.PROVIDER_ERROR]: "listen_along_error_unknown",
};

/** Why a listen-along ended, as the listener is told. LEFT is their own doing and says nothing. */
export const LISTEN_ALONG_END_KEYS: Partial<Record<ListenAlongEndReason, string>> = {
  [ListenAlongEndReason.HOST_STOPPED]: "listen_along_ended_host_stopped",
  [ListenAlongEndReason.HOST_OFFLINE]: "listen_along_ended_host_offline",
  [ListenAlongEndReason.HOST_DISALLOWED]: "listen_along_ended_host_disallowed",
  [ListenAlongEndReason.NO_ACTIVE_DEVICE]: "listen_along_ended_no_device",
  [ListenAlongEndReason.PROVIDER_ERROR]: "listen_along_ended_error",
};

export const BEGIN_CONNECT_ERROR_KEYS: Record<BeginConnectError, string> = {
  [BeginConnectError.NONE]: "connections_error_unknown",
  [BeginConnectError.PROVIDER_DISABLED]: "connections_error_disabled",
  [BeginConnectError.PROVIDER_ALREADY_LINKED]: "connections_error_already_linked",
  [BeginConnectError.RATE_LIMITED]: "connections_error_rate_limited",
  [BeginConnectError.INTERNAL_ERROR]: "connections_error_unknown",
  [BeginConnectError.CONNECTION_SUSPENDED]: "connections_error_suspended",
};

export const COMPLETE_CONNECT_ERROR_KEYS: Record<CompleteConnectError, string> = {
  [CompleteConnectError.NONE]: "connections_error_unknown",
  [CompleteConnectError.EXPIRED]: "connections_error_expired",
  [CompleteConnectError.WRONG_USER]: "connections_error_wrong_user",
  [CompleteConnectError.ALREADY_LINKED_ELSEWHERE]: "connections_error_linked_elsewhere",
  [CompleteConnectError.PROVIDER_ALREADY_LINKED]: "connections_error_already_linked",
  [CompleteConnectError.SUSPENDED]: "connections_error_suspended",
  [CompleteConnectError.INTERNAL_ERROR]: "connections_error_unknown",
};

export const CONNECTION_ERROR_KEYS: Record<ConnectionError, string> = {
  [ConnectionError.NONE]: "connections_error_unknown",
  [ConnectionError.NOT_LINKED]: "connections_error_not_linked",
  [ConnectionError.NEEDS_REAUTH]: "connections_error_needs_reauth",
  [ConnectionError.COOLDOWN]: "connections_error_cooldown",
  [ConnectionError.OPTION_NOT_SUPPORTED]: "connections_error_option",
  [ConnectionError.PROVIDER_ERROR]: "connections_error_provider",
  [ConnectionError.INTERNAL_ERROR]: "connections_error_unknown",
};

/**
 * The caller's linked accounts and listen-along party.
 *
 * Linking happens in the system browser: `connect` asks the server for the provider's sign-in page
 * and opens it, and the result comes back as `UserConnectionsUpdated` on this account's own
 * stream. Nothing is polled; a missed event is covered by reloading when the settings page is
 * shown or the window regains focus while a sign-in is pending.
 */
export const useConnectionsStore = defineStore("connections", () => {
  const api = useApi();
  const features = useFeatureFlags();
  let generation = 0;

  const providers = ref<ConnectionProviderInfo[]>([]);
  const mine = ref<UserConnection[]>([]);
  const loaded = ref(false);
  const loading = ref(false);
  /** The provider whose browser sign-in was started from here and has not come back yet. */
  const pending = ref<ConnectionProvider | null>(null);
  const listenAlong = ref<ListenAlongState | null>(null);

  const linkedProviders = computed(() => new Set(mine.value.map((c) => c.provider)));
  const available = computed(() => sortByProvider(providers.value).filter((p) => !linkedProviders.value.has(p.provider)));
  const capabilitiesOf = (provider: ConnectionProvider) =>
    providers.value.find((p) => p.provider === provider)?.capabilities ?? 0;

  watch(() => features.connectionsActive, (enabled, _, onCleanup) => {
    if (!enabled) return;
    const bus = useBus();
    const updated = bus.onServerEvent<UserConnectionsUpdated>("UserConnectionsUpdated", (e) => apply([...e.connections]));

    const changed = bus.onServerEvent<ListenAlongChanged>("ListenAlongChanged", (e) => {
      listenAlong.value = e.listeners.length > 0
        ? { hostUserId: e.hostUserId, listeners: [...e.listeners], track: e.track }
        : null;
    });

    const ended = bus.onServerEvent<ListenAlongEnded>("ListenAlongEnded", (e) => {
      if (listenAlong.value?.hostUserId === e.hostUserId) listenAlong.value = null;

      const key = LISTEN_ALONG_END_KEYS[e.reason];
      if (key) {
        const { t } = useLocale();
        useToast().toast({ title: t("listen_along_ended"), description: t(key) });
      }
    });
    onCleanup(() => {
      updated.unsubscribe();
      changed.unsubscribe();
      ended.unsubscribe();
      reset();
    });
  }, { immediate: true, flush: "sync" });

  function apply(connections: UserConnection[]) {
    mine.value = sortByProvider(connections);
    loaded.value = true;
    if (pending.value !== null && linkedProviders.value.has(pending.value)) pending.value = null;
  }

  async function load(): Promise<void> {
    if (!features.connectionsActive) return;
    const current = generation;
    loading.value = true;
    try {
      const [offered, linked] = await Promise.all([
        api.connectionsInteraction.GetProviders(),
        api.connectionsInteraction.GetMyConnections(),
      ]);
      if (current !== generation) return;
      providers.value = [...offered];
      apply([...linked]);
    } catch (e) {
      logger.error("[connections] failed to load", e);
    } finally {
      if (current === generation) loading.value = false;
    }
  }

  /** The server's return-to hint: the desktop app gets an argon:// link back, the web a page to close. */
  function returnKind(): ConnectReturnKind {
    return isDesktop ? ConnectReturnKind.DESKTOP : ConnectReturnKind.WEB;
  }

  /**
   * Starts a browser sign-in. NONE when the browser was opened; otherwise the refusal, so the page
   * can offer to replace an account already linked.
   */
  async function connect(provider: ConnectionProvider, replace = false): Promise<BeginConnectError> {
    if (!features.connectionsActive) return BeginConnectError.PROVIDER_DISABLED;
    const current = generation;
    const result = await api.connectionsInteraction.BeginConnect(provider, returnKind(), replace);
    if (current !== generation) return BeginConnectError.PROVIDER_DISABLED;
    if (result.isFailedBeginConnect()) return result.error;
    if (!result.isSuccessBeginConnect()) return BeginConnectError.INTERNAL_ERROR;

    pending.value = provider;
    openExternalUrl(result.url);
    return BeginConnectError.NONE;
  }

  function cancelPending() {
    pending.value = null;
  }

  /**
   * The desktop's half of the hand-off: the callback page opened `argon://connections/complete`
   * with the handshake and its one-time key, and the link is finished as the account signed in here.
   */
  async function complete(handshakeId: string, key: string): Promise<void> {
    if (!features.connectionsActive) return;
    const current = generation;
    const { t } = useLocale();
    const { toast } = useToast();
    try {
      const result = await api.connectionsInteraction.CompleteConnect(handshakeId, key);
      if (current !== generation) return;
      if (result.isSuccessCompleteConnect()) {
        pending.value = null;
        toast({ title: t("connections_linked", { provider: providerMeta(result.provider)?.name ?? "", name: result.name }) });
        await load();
        return;
      }
      const error = result.isFailedCompleteConnect() ? result.error : CompleteConnectError.INTERNAL_ERROR;
      pending.value = null;
      toast({ title: t("error"), description: t(COMPLETE_CONNECT_ERROR_KEYS[error] ?? "connections_error_unknown"), variant: "destructive" });
    } catch (e) {
      if (current !== generation) return;
      logger.error("[connections] completing a hand-off failed", e);
      toast({ title: t("error"), description: t("connections_error_unknown"), variant: "destructive" });
    }
  }

  async function disconnect(provider: ConnectionProvider): Promise<boolean> {
    if (!features.connectionsActive) return false;
    const current = generation;
    const done = await api.connectionsInteraction.Disconnect(provider);
    if (current !== generation) return false;
    if (done) mine.value = mine.value.filter((c) => c.provider !== provider);
    return done;
  }

  async function updateOptions(provider: ConnectionProvider, patch: IonPartial<ConnectionOptions>): Promise<ConnectionError> {
    if (!features.connectionsActive) return ConnectionError.OPTION_NOT_SUPPORTED;
    const current = generation;
    const result = await api.connectionsInteraction.UpdateOptions(provider, patch);
    if (current !== generation) return ConnectionError.OPTION_NOT_SUPPORTED;
    if (result.isSuccessUpdateConnection()) {
      replace(result.connection);
      return ConnectionError.NONE;
    }
    return result.isFailedUpdateConnection() ? result.error : ConnectionError.INTERNAL_ERROR;
  }

  async function refresh(provider: ConnectionProvider): Promise<ConnectionError> {
    if (!features.connectionsActive) return ConnectionError.OPTION_NOT_SUPPORTED;
    const current = generation;
    const result = await api.connectionsInteraction.RefreshConnection(provider);
    if (current !== generation) return ConnectionError.OPTION_NOT_SUPPORTED;
    if (result.isSuccessRefreshConnection()) {
      replace(result.connection);
      return ConnectionError.NONE;
    }
    return result.isFailedRefreshConnection() ? result.error : ConnectionError.INTERNAL_ERROR;
  }

  function replace(connection: UserConnection) {
    mine.value = sortByProvider([...mine.value.filter((c) => c.provider !== connection.provider), connection]);
  }

  /** Someone else's connections, for a card that was not handed them with the profile. */
  async function connectionsOf(userId: string): Promise<ProfileConnection[]> {
    if (!features.connectionsActive) return [];
    const current = generation;
    try {
      const connections = await api.connectionsInteraction.GetUserConnections(userId);
      return current === generation ? sortByProvider([...connections]) : [];
    } catch (e) {
      logger.warn("[connections] failed to load a user's connections", e);
      return [];
    }
  }

  async function joinListenAlong(hostUserId: string): Promise<ListenAlongError> {
    if (!features.connectionsActive) return ListenAlongError.NOT_VISIBLE;
    const current = generation;
    const result = await api.connectionsInteraction.JoinListenAlong(hostUserId);
    if (current !== generation) return ListenAlongError.NOT_VISIBLE;
    if (result.isSuccessListenAlong()) {
      listenAlong.value = result.state;
      return ListenAlongError.NONE;
    }
    return result.isFailedListenAlong() ? result.error : ListenAlongError.PROVIDER_ERROR;
  }

  async function leaveListenAlong(): Promise<void> {
    if (!features.connectionsActive) return;
    const current = generation;
    try {
      await api.connectionsInteraction.LeaveListenAlong();
    } finally {
      if (current === generation) listenAlong.value = null;
    }
  }

  async function loadListenAlong(): Promise<void> {
    if (!features.connectionsActive) return;
    const current = generation;
    try {
      const state = await api.connectionsInteraction.GetListenAlongState();
      if (current === generation) listenAlong.value = state;
    } catch (e) {
      logger.warn("[connections] failed to load the listen-along state", e);
    }
  }

  function isListeningAlongWith(hostUserId: string, myUserId: string | undefined): boolean {
    const party = listenAlong.value;
    return !!party && !!myUserId && party.hostUserId === hostUserId && party.listeners.includes(myUserId);
  }

  function reset() {
    generation++;
    providers.value = [];
    mine.value = [];
    loaded.value = false;
    loading.value = false;
    pending.value = null;
    listenAlong.value = null;
  }
  onSessionReset(reset);

  return {
    providers,
    mine,
    loaded,
    loading,
    pending,
    listenAlong,
    available,
    capabilitiesOf,
    load,
    connect,
    cancelPending,
    complete,
    disconnect,
    updateOptions,
    refresh,
    connectionsOf,
    joinListenAlong,
    leaveListenAlong,
    loadListenAlong,
    isListeningAlongWith,
  };
});
