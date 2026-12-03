import { logger } from "@argon/core";
import { FeatureFlagActivated } from "@argon/glue";
import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { useApi } from "@/store/system/apiStore";
import { useBus } from "@/store/realtime/busStore";
import { onSessionReset } from "@/store/system/sessionLifecycle";

export const FeatureFlagKeys = {
  DASHBOARD_DIALPAD_ACTIVE: "af.dashboard.dialpad.active",
  INVENTORY_ACTIVE: "af.inventory.active",
  WARDROBE_ACTIVE: "af.wardrobe.active",
  CONNECTIONS_ACTIVE: "af.connections.active",
  PROFILE_COINS_ACTIVE: "af.profile.coins.active",
  LEVELING_ACTIVE: "af.leveling.active",
  NOTIFICATION_ACTIVE: "af.notification.active",
  PLAYFRAME_ACTIVE: "af.playframe.active",
  USER_SETTINGS_PASSKEY_ACTIVE: "af.user.settings.passkey.active",
  USER_SETTINGS_AUTO_DELETE_ACCOUNT_ACTIVE: "af.user.settings.auto-delete-account.active",
  DASHBOARD_ECHO_ACTIVE: "af.dashboard.echo.active",
  DASHBOARD_DM_ACTIVE: "af.dashboard.dm.active",
  ULTIMA_ACTIVE: "af.ultima.active",
  BOOSTS_ACTIVE: "af.boosts.active",
  SPLIT_VIEW_ACTIVE: "af.split-view.active",
  UI_DENSITY_ACTIVE: "af.ui-density.active",
  OVERLAY_GAMES_ENABLED: "af.overlay.games.enabled",
  SCREENCAST_DRAWING: "af.screencast.drawing",
  CHAT_GIFS_SELECTOR: "af.chat.gifs-selector",
  STICKERS_AND_EMOJI: "af.stickers_and_emoji",
} as const;

export type FeatureFlagKey = (typeof FeatureFlagKeys)[keyof typeof FeatureFlagKeys];

// These features are unavailable in this client, including for accounts with a server override.
const disabledInClient = new Set<string>([
  FeatureFlagKeys.DASHBOARD_DIALPAD_ACTIVE,
  FeatureFlagKeys.INVENTORY_ACTIVE,
  FeatureFlagKeys.LEVELING_ACTIVE,
  FeatureFlagKeys.ULTIMA_ACTIVE,
  FeatureFlagKeys.BOOSTS_ACTIVE,
]);

export const useFeatureFlags = defineStore("featureFlags", () => {
  const api = useApi();
  const bus = useBus();

  const defaultFlags = (): Record<string, boolean> => ({
    [FeatureFlagKeys.DASHBOARD_DIALPAD_ACTIVE]: false,
    [FeatureFlagKeys.INVENTORY_ACTIVE]: false,
    [FeatureFlagKeys.PROFILE_COINS_ACTIVE]: true,
    [FeatureFlagKeys.WARDROBE_ACTIVE]: false,
    [FeatureFlagKeys.CONNECTIONS_ACTIVE]: false,
    [FeatureFlagKeys.LEVELING_ACTIVE]: false,
    [FeatureFlagKeys.NOTIFICATION_ACTIVE]: false,
    [FeatureFlagKeys.PLAYFRAME_ACTIVE]: false,
    [FeatureFlagKeys.USER_SETTINGS_PASSKEY_ACTIVE]: true,
    [FeatureFlagKeys.USER_SETTINGS_AUTO_DELETE_ACCOUNT_ACTIVE]: false,
    [FeatureFlagKeys.DASHBOARD_ECHO_ACTIVE]: true,
    [FeatureFlagKeys.DASHBOARD_DM_ACTIVE]: true,
    [FeatureFlagKeys.ULTIMA_ACTIVE]: false,
    [FeatureFlagKeys.BOOSTS_ACTIVE]: false,
    [FeatureFlagKeys.SPLIT_VIEW_ACTIVE]: false,
    [FeatureFlagKeys.UI_DENSITY_ACTIVE]: false,
    [FeatureFlagKeys.OVERLAY_GAMES_ENABLED]: false,
    [FeatureFlagKeys.SCREENCAST_DRAWING]: true,
    [FeatureFlagKeys.CHAT_GIFS_SELECTOR]: false,
    [FeatureFlagKeys.STICKERS_AND_EMOJI]: false,
  });

  const flags = ref<Record<string, boolean>>(defaultFlags());

  const isLoaded = ref(false);
  // An activation received while a snapshot is in flight takes precedence over that snapshot.
  let pendingChanges: Map<string, boolean> | null = null;

  // Seamless account switch: reset to defaults; loadFeatureFlags() repopulates for the new account.
  onSessionReset(() => {
    pendingChanges = null;
    flags.value = defaultFlags();
    isLoaded.value = false;
  });

  async function loadFeatureFlags(): Promise<void> {
    const changes = new Map<string, boolean>();
    pendingChanges = changes;
    try {
      const serverFlags = await api.featureFlagInteraction.GetMyFeatureFlags();
      if (pendingChanges !== changes) return;

      const next = defaultFlags();
      for (const flag of serverFlags) {
        if (Object.hasOwn(next, flag.flagId) && !disabledInClient.has(flag.flagId)) {
          next[flag.flagId] = flag.isEnabled;
        }
      }
      for (const [key, enabled] of changes) next[key] = enabled;
      flags.value = next;

      logger.info("Feature flags loaded", flags.value);
      isLoaded.value = true;
    } catch (error) {
      logger.error("Failed to load feature flags", error);
    } finally {
      if (pendingChanges === changes) pendingChanges = null;
    }
  }

  function isEnabled(flagKey: FeatureFlagKey): boolean {
    return flags.value[flagKey] ?? false;
  }

  function subscribeToEvents(currentUserId: () => string | undefined): void {
    bus.onServerEvent<FeatureFlagActivated>("FeatureFlagActivated", (event) => {
      if (event.userId !== currentUserId()) return;
      if (!Object.hasOwn(flags.value, event.flagId) || disabledInClient.has(event.flagId)) {
        logger.debug("Ignoring unavailable feature flag", event.flagId);
        return;
      }

      pendingChanges?.set(event.flagId, event.isEnabled);
      flags.value[event.flagId] = event.isEnabled;
      logger.info("Feature flag activated", event.flagId, event.isEnabled, event.variant);
    });
  }

  const dialpadActive = computed(() => flags.value[FeatureFlagKeys.DASHBOARD_DIALPAD_ACTIVE]);
  const inventoryActive = computed(() => flags.value[FeatureFlagKeys.INVENTORY_ACTIVE]);
  const profileCoinsActive = computed(() => flags.value[FeatureFlagKeys.PROFILE_COINS_ACTIVE]);
  const wardrobeActive = computed(() => flags.value[FeatureFlagKeys.WARDROBE_ACTIVE]);
  const connectionsActive = computed(() => flags.value[FeatureFlagKeys.CONNECTIONS_ACTIVE]);
  const levelingActive = computed(() => flags.value[FeatureFlagKeys.LEVELING_ACTIVE]);
  const notificationActive = computed(() => flags.value[FeatureFlagKeys.NOTIFICATION_ACTIVE]);
  const playframeActive = computed(() => flags.value[FeatureFlagKeys.PLAYFRAME_ACTIVE]);
  const passkeyActive = computed(() => flags.value[FeatureFlagKeys.USER_SETTINGS_PASSKEY_ACTIVE]);
  const autoDeleteAccountActive = computed(() => flags.value[FeatureFlagKeys.USER_SETTINGS_AUTO_DELETE_ACCOUNT_ACTIVE]);
  const echoActive = computed(() => flags.value[FeatureFlagKeys.DASHBOARD_ECHO_ACTIVE]);
  const dmActive = computed(() => flags.value[FeatureFlagKeys.DASHBOARD_DM_ACTIVE]);
  const ultimaActive = computed(() => flags.value[FeatureFlagKeys.ULTIMA_ACTIVE]);
  const boostsActive = computed(() => flags.value[FeatureFlagKeys.BOOSTS_ACTIVE]);
  const splitViewActive = computed(() => flags.value[FeatureFlagKeys.SPLIT_VIEW_ACTIVE]);
  const uiDensityActive = computed(() => flags.value[FeatureFlagKeys.UI_DENSITY_ACTIVE]);
  const overlayGamesEnabled = computed(() => flags.value[FeatureFlagKeys.OVERLAY_GAMES_ENABLED]);
  const screencastDrawingActive = computed(() => flags.value[FeatureFlagKeys.SCREENCAST_DRAWING]);
  const gifsSelectorActive = computed(() => flags.value[FeatureFlagKeys.CHAT_GIFS_SELECTOR]);
  /** Sending stickers (the picker tab, the send path). Stickers and custom emoji received always render. */
  const stickersAndEmojiActive = computed(() => flags.value[FeatureFlagKeys.STICKERS_AND_EMOJI]);

  return {
    flags,
    isLoaded,
    loadFeatureFlags,
    subscribeToEvents,
    isEnabled,
    dialpadActive,
    inventoryActive,
    profileCoinsActive,
    wardrobeActive,
    connectionsActive,
    levelingActive, 
    notificationActive,
    playframeActive,
    passkeyActive,
    autoDeleteAccountActive,
    echoActive,
    dmActive,
    ultimaActive,
    boostsActive,
    splitViewActive,
    uiDensityActive,
    overlayGamesEnabled,
    screencastDrawingActive,
    gifsSelectorActive,
    stickersAndEmojiActive,
  };
});
