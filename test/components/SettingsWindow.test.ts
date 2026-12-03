import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { expect, test, vi } from "vitest";
import { nextTick } from "vue";
import SettingsWindow from "@/components/SettingsWindow.vue";
import { useWindow } from "@/store/ui/windowStore";

vi.mock("@/store/system/localeStore", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/store/features/featureFlagsStore", () => ({
  useFeatureFlags: () => ({ ultimaActive: false, boostsActive: false, overlayGamesEnabled: false }),
}));
vi.mock("@/components/settings/ProfileSettings.vue", () => ({ __esModule: true, default: { template: "<div data-account />" } }));
vi.mock("@/components/settings/ConnectionsSettings.vue", () => ({ __esModule: true, default: { template: "<div data-connections />" } }));

test("direct links open available settings and fall back to Account for unavailable sections", async () => {
  setActivePinia(createPinia());
  const windows = useWindow();
  windows.openSettings("connections");
  const passthrough = { template: "<div><slot /></div>" };
  const wrapper = mount(SettingsWindow, {
    global: {
      stubs: { Drawer: passthrough, DrawerContent: passthrough, DrawerHeader: true, Button: passthrough },
    },
  });
  try {
    await vi.dynamicImportSettled();
    expect(wrapper.find("[data-connections]").exists()).toBe(true);
    for (const id of ["activity", "ultima", "boosts", "transactions", "overlay", "unknown"]) {
      windows.openSettings(id);
      await nextTick();
      await vi.dynamicImportSettled();
      expect(wrapper.findAll(".nav-item").map(button => button.text())).not.toContain(id);
      expect(wrapper.find("[data-account]").exists()).toBe(true);
    }
  } finally {
    wrapper.unmount();
  }
});
