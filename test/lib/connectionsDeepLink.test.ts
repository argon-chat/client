import { beforeEach, expect, test, vi } from "vitest";
import { handleDeepLink } from "@/lib/deeplink";
import { isSwitchingAccount, sessionEpoch } from "@/store/system/sessionLifecycle";

const h = await vi.hoisted(async () => {
  const { reactive } = await import("vue");
  return {
    features: reactive({ isLoaded: true, connectionsActive: false }),
    app: reactive({ isLoaded: true, isFailedLoad: false }),
    openSettings: vi.fn(),
    complete: vi.fn(),
    load: vi.fn(),
    warn: vi.fn(),
  };
});

vi.mock("@argon/core", () => ({ logger: { warn: h.warn } }));
vi.mock("@/store/features/featureFlagsStore", () => ({ useFeatureFlags: () => h.features }));
vi.mock("@/store/features/connectionsStore", () => ({ useConnectionsStore: () => h }));
vi.mock("@/store/system/appState", () => ({ useAppState: () => h.app }));
vi.mock("@/store/ui/windowStore", () => ({ useWindow: () => h }));

const completeUrl = "argon://connections/complete?h=handshake&k=one-time-key";
const linkedUrl = "argon://connections/linked?provider=spotify";

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(h.features, { isLoaded: true, connectionsActive: false });
  Object.assign(h.app, { isLoaded: true, isFailedLoad: false });
  isSwitchingAccount.value = false;
  sessionEpoch.value = 0;
  localStorage.clear();
});

test("disabled callbacks are consumed without opening settings, sending the key or logging the URL", async () => {
  expect(handleDeepLink(linkedUrl)).toBe(true);
  expect(handleDeepLink(completeUrl)).toBe(true);
  await vi.dynamicImportSettled();
  expect(h.openSettings).not.toHaveBeenCalled();
  expect(h.complete).not.toHaveBeenCalled();
  expect(h.load).not.toHaveBeenCalled();
  expect(h.warn).not.toHaveBeenCalled();
});

test("an enabled account can return to settings and complete a browser hand-off", async () => {
  h.features.connectionsActive = true;
  handleDeepLink(linkedUrl);
  handleDeepLink(completeUrl);
  await vi.dynamicImportSettled();
  expect(h.openSettings.mock.calls).toEqual([["connections"], ["connections"]]);
  expect(h.load).toHaveBeenCalledOnce();
  expect(h.complete).toHaveBeenCalledExactlyOnceWith("handshake", "one-time-key");
});

test("a cold launch waits for the current account's feature flags", async () => {
  h.features.isLoaded = false;
  h.app.isLoaded = false;
  handleDeepLink(completeUrl);
  await vi.dynamicImportSettled();
  expect(h.complete).not.toHaveBeenCalled();
  Object.assign(h.features, { connectionsActive: true, isLoaded: true });
  await vi.waitFor(() => expect(h.complete).toHaveBeenCalledExactlyOnceWith("handshake", "one-time-key"));
});

test("a cold callback cannot follow the user into another account", async () => {
  h.features.isLoaded = false;
  h.app.isLoaded = false;
  handleDeepLink(completeUrl);
  await vi.dynamicImportSettled();
  sessionEpoch.value++;
  Object.assign(h.features, { connectionsActive: true, isLoaded: true });
  await vi.dynamicImportSettled();
  expect(h.openSettings).not.toHaveBeenCalled();
  expect(h.complete).not.toHaveBeenCalled();
});

test("a signed-out boot consumes the pending callback before a later login", async () => {
  h.features.isLoaded = false;
  h.app.isLoaded = false;
  handleDeepLink(completeUrl);
  await vi.dynamicImportSettled();
  h.app.isLoaded = true;
  await vi.dynamicImportSettled();
  Object.assign(h.features, { connectionsActive: true, isLoaded: true });
  await vi.dynamicImportSettled();
  expect(h.complete).not.toHaveBeenCalled();
});
