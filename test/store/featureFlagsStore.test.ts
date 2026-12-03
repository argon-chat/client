import { beforeEach, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { FeatureFlagKeys, useFeatureFlags } from "@/store/features/featureFlagsStore";

type Toggle = { flagId: string; isEnabled: boolean };
const h = vi.hoisted(() => ({
  load: vi.fn<() => Promise<Toggle[]>>(),
  activate: undefined as ((event: Toggle & { userId: string }) => void) | undefined,
  reset: undefined as (() => void) | undefined,
}));

vi.mock("@argon/core", () => ({ logger: { info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));
vi.mock("@/store/system/apiStore", () => ({ useApi: () => ({ featureFlagInteraction: { GetMyFeatureFlags: h.load } }) }));
vi.mock("@/store/realtime/busStore", () => ({
  useBus: () => ({ onServerEvent: (_key: string, handler: (event: Toggle & { userId: string }) => void) => { h.activate = handler; } }),
}));
vi.mock("@/store/system/sessionLifecycle", () => ({ onSessionReset: (reset: () => void) => { h.reset = reset; } }));

beforeEach(() => {
  setActivePinia(createPinia());
  h.load.mockReset();
});

test("disabled features stay off at startup, after server flags load, and on live activation", async () => {
  const store = useFeatureFlags();
  const disabled = [FeatureFlagKeys.DASHBOARD_DIALPAD_ACTIVE, FeatureFlagKeys.INVENTORY_ACTIVE,
    FeatureFlagKeys.LEVELING_ACTIVE, FeatureFlagKeys.ULTIMA_ACTIVE, FeatureFlagKeys.BOOSTS_ACTIVE];
  const assertDisabled = () => {
    for (const key of disabled) expect(store.isEnabled(key)).toBe(false);
  };
  assertDisabled();
  expect(store.wardrobeActive).toBe(false);
  h.load.mockResolvedValue([...disabled, FeatureFlagKeys.WARDROBE_ACTIVE].map(flagId => ({ flagId, isEnabled: true })));
  await store.loadFeatureFlags();
  assertDisabled();
  expect(store.wardrobeActive).toBe(true);

  store.subscribeToEvents(() => "me");
  for (const flagId of disabled) h.activate!({ userId: "me", flagId, isEnabled: true });
  h.activate!({ userId: "me", flagId: FeatureFlagKeys.WARDROBE_ACTIVE, isEnabled: false });
  assertDisabled();
  expect(store.wardrobeActive).toBe(false);
});

test.each([
  FeatureFlagKeys.WARDROBE_ACTIVE,
  FeatureFlagKeys.CONNECTIONS_ACTIVE,
])("%s follows the current account's latest access", async (flagId) => {
  const store = useFeatureFlags();
  expect(store.isEnabled(flagId)).toBe(false);
  store.subscribeToEvents(() => "me");
  h.activate!({ userId: "another-account", flagId, isEnabled: true });
  expect(store.isEnabled(flagId)).toBe(false);

  h.load.mockResolvedValue([{ flagId, isEnabled: true }]);
  const pending = store.loadFeatureFlags();
  h.activate!({ userId: "me", flagId, isEnabled: false });
  await pending;
  expect(store.isEnabled(flagId)).toBe(false);

  await store.loadFeatureFlags();
  expect(store.isEnabled(flagId)).toBe(true);
  h.load.mockResolvedValue([]);
  await store.loadFeatureFlags();
  expect(store.isEnabled(flagId)).toBe(false);
});

test("a previous account's response cannot enable Wardrobe after a session reset", async () => {
  const store = useFeatureFlags();
  let finish!: (flags: Toggle[]) => void;
  h.load.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const previous = store.loadFeatureFlags();
  h.reset!();
  finish([{ flagId: FeatureFlagKeys.WARDROBE_ACTIVE, isEnabled: true }]);
  await previous;
  expect(store.wardrobeActive).toBe(false);
  expect(store.isLoaded).toBe(false);
});
