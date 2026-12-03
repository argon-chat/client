<template>
    <Drawer :open="windows.settingsOpen" :dismissible="false" :should-scale-background="false">
        <DrawerContent class="sm:min-h-[95%] h-2 p-4 sm:px-40">
            <DrawerHeader class="grid grid-cols-[1fr_auto] items-start gap-4">
                <div class="fade-in">
                    <DrawerTitle>{{ t("settings") }}</DrawerTitle>
                    <DrawerDescription>{{ t("manage_settings") }}</DrawerDescription>
                </div>

                <button 
                    @click="closeSettings" 
                    class="close-button transition-all duration-200 hover:scale-110 icon-motion icon-motion--pop"
                    aria-label="Close settings"
                >
                    <CircleXIcon class="w-10 h-10" />
                </button>
            </DrawerHeader>

            <div class="settings-layout justify-center flex flex-1 space-x-4">
                <nav class="settings-nav flex-shrink-0 w-48 p-4 text-white space-y-2 rounded-lg isolate">
                    <TransitionGroup name="nav-list" tag="div" class="space-y-2">
                        <Button 
                            v-for="category in visibleCategories" 
                            :key="category.id"
                            :variant="selectedCategory.id !== category.id ? 'ghost' : 'default'"
                            @click="requestedCategory = category.id"
                            class="nav-item px-4 py-2 rounded-md w-full transition-all duration-200 hover:scale-[1.02] justify-center">
                            {{ t(category.id) }}
                        </Button>
                    </TransitionGroup>
                </nav>
                
                <div class="settings-content flex-1 p-6 pb-8 text-white overflow-y-auto scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-gray-800">
                    <Transition name="slide-fade" mode="out-in">
                        <component :is="selectedCategory.component" :key="selectedCategory.id" />
                    </Transition>
                </div>
            </div>
        </DrawerContent>
    </Drawer>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, defineAsyncComponent, watch } from "vue";
import {
    Drawer,
    DrawerContent,
    DrawerHeader,
    DrawerTitle,
    DrawerDescription,
} from "@argon/ui/drawer";
import { Button } from "@argon/ui/button";
import { useWindow } from "@/store/ui/windowStore";
import { CircleXIcon } from "lucide-vue-next";
import { useLocale } from "@/store/system/localeStore";

// Load each panel only when its category is selected.
const ProfileSettings = defineAsyncComponent(() => import("@/components/settings/ProfileSettings.vue"));
const ApplicationSettings = defineAsyncComponent(() => import("./settings/ApplicationSettings.vue"));
const HotKeySettings = defineAsyncComponent(() => import("./settings/HotKeySettings.vue"));
const LanguageSettings = defineAsyncComponent(() => import("./settings/LanguageSettings.vue"));
const AudioSettings = defineAsyncComponent(() => import("./settings/AudioSettings.vue"));
const AppearanceSettings = defineAsyncComponent(() => import("./settings/AppearanceSettings.vue"));
const StorageSettings = defineAsyncComponent(() => import("./settings/StorageSettings.vue"));
const GameOverlaySettings = defineAsyncComponent(() => import("./settings/GameOverlaySettings.vue"));
const UltimaSettings = defineAsyncComponent(() => import("./settings/UltimaSettings.vue"));
const BoostSettings = defineAsyncComponent(() => import("./settings/BoostSettings.vue"));
const TransactionSettings = defineAsyncComponent(() => import("./settings/TransactionSettings.vue"));
const ConnectionsSettings = defineAsyncComponent(() => import("./settings/ConnectionsSettings.vue"));
import { useFeatureFlags } from "@/store/features/featureFlagsStore";
import { isEscapeLayerOpen } from "@/lib/modalLayers";

// Stores
const { t } = useLocale();
const windows = useWindow();
const featureFlags = useFeatureFlags();

// The in-game overlay is Windows-only (libovl / layered windows), so hide its tab on macOS.
const isMac = navigator.userAgent.includes("Mac");

const visibleCategories = computed(() => [
    { id: "account", component: ProfileSettings },
    { id: "connections", component: ConnectionsSettings, hidden: !featureFlags.connectionsActive },
    { id: "ultima", component: UltimaSettings, hidden: !featureFlags.ultimaActive },
    { id: "boosts", component: BoostSettings, hidden: !featureFlags.boostsActive },
    { id: "transactions", component: TransactionSettings, hidden: !featureFlags.ultimaActive },
    { id: "appearance", component: AppearanceSettings },
    { id: "application", component: ApplicationSettings },
    { id: "audio", component: AudioSettings },
    { id: "hotkeys", component: HotKeySettings },
    { id: "languages", component: LanguageSettings },
    { id: "storages", component: StorageSettings },
    { id: "overlay", component: GameOverlaySettings, hidden: !featureFlags.overlayGamesEnabled || isMac },
].filter(category => !category.hidden));

const requestedCategory = ref("account");
const selectedCategory = computed(() =>
    visibleCategories.value.find(category => category.id === requestedCategory.value) ?? visibleCategories.value[0]
);

watch(() => windows.settingsCategory, (category) => {
    if (!category) return;
    requestedCategory.value = category;
    windows.settingsCategory = null;
}, { immediate: true });

// Methods
const closeSettings = () => {
    windows.settingsOpen = false;
};

const handleEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !windows.settingsOpen) {
        return;
    }

    // A dialog that claimed Escape owns it; one press must not close both.
    if (isEscapeLayerOpen()) {
        return;
    }

    closeSettings();
};

// Lifecycle
onMounted(() => {
    window.addEventListener("keydown", handleEscape);
});

onUnmounted(() => {
    window.removeEventListener("keydown", handleEscape);
});
</script>

<style scoped>
/* Layout */
.settings-layout {
    height: 100%;
}

.settings-nav {
    display: flex;
    flex-direction: column;
    backface-visibility: hidden;
    overflow: hidden;
    contain: layout paint;
    box-shadow: none;
    border: none;
}

.nav-item {
    text-align: left;
    backface-visibility: hidden;
    box-shadow: none;
    border: none;
}

.settings-content {
    border-left: 1px solid hsl(var(--border));
}

.settings-content::after {
    content: '';
    display: block;
    height: 8rem;
}

.close-button {
    background: none;
    border: none;
    font-size: 1.5rem;
    color: #9ca3af;
    cursor: pointer;
}

.close-button:hover {
    color: #f87171;
}

/* Fade in animation */
.fade-in {
    animation: fadeIn 0.3s ease-in;
}

@keyframes fadeIn {
    from {
        opacity: 0;
        transform: translateY(-10px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

/* Slide fade transition for content */
.slide-fade-enter-active {
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.slide-fade-leave-active {
    transition: all 0.2s cubic-bezier(0.4, 0, 1, 1);
}

.slide-fade-enter-from {
    transform: translateX(20px);
    opacity: 0;
}

.slide-fade-leave-to {
    transform: translateX(-20px);
    opacity: 0;
}

/* Nav list transitions */
.nav-list-move,
.nav-list-enter-active,
.nav-list-leave-active {
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.nav-list-enter-from {
    opacity: 0;
    transform: translateX(-30px);
}

.nav-list-leave-to {
    opacity: 0;
    transform: translateX(30px);
}

.nav-list-leave-active {
    position: absolute;
}
</style>
