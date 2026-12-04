// Dexie reads the global Promise constructor when its module initializes.
import "./lib/sk/aotPromise";
// Apply saved SDK window preferences before mounting the application.
import "./lib/sk/bootstrap";
import "./lib/sk/window";
//@ts-ignore
import "@argon/assets/styles";
import "@argon-chat/emojix/style.css";
import "./styles/reduced-motion.css";
import "./styles/power-save.css";
import "./styles/decor-paused.css";
import "./styles/icon-motion.css";
import "./styles/haptics.css";
import "./styles/ultrawide.css";

import "@argon/glue";

import tailwindColorMap from "../tailwind-colors.json";

import { initSentry } from "@argon/sentry";
import App from "./App.vue";
import router from "./router";

import { createApp, type Plugin } from "vue";
import { createPinia } from "pinia";
import { MotionPlugin } from "@vueuse/motion";
import { readPersistedValue } from "@argon/storage";
import { i18n, ensureLocale } from "./lib/i18n";
import { createEmojix, initializeEmojix } from "@argon-chat/emojix";
import { evaluateBootGate, renderBootGate } from "./lib/bootGate";
import { isWeb } from "./lib/platform";
import { isSk } from "./lib/sk";
import { initMediaCache } from "./lib/webMediaCache";
import { installWebSocketStreamShim } from "./lib/shims/webSocketStream";
import { installTranslatedDomGuard } from "./lib/shims/translatedDom";
import { installStaleBuildRecovery } from "./lib/staleBuild";

// From __ARGON_BUILD__, not package.json. The placeholders in package.json are only rewritten by
// the NUKE desktop pipeline, so every other build — the dev server, `bun run build`, Cloudflare
// Pages — used to ship them verbatim and report itself as `v0.0.0 {branch}`.
window.ui_version = __ARGON_BUILD__.version;
window.ui_buildtime = __ARGON_BUILD__.builtAt;
window.ui_fullversion = __ARGON_BUILD__.fullVersion;
window.ui_branch = __ARGON_BUILD__.branch;
(window as any).tailwindColorMap = tailwindColorMap;

// BEFORE the gate, on purpose. `WebSocketStream` is Chromium-only, and the gate requires it — so
// without this Firefox and Safari were turned away at the door over an interface that is a thin
// wrapper around a WebSocket every browser has. Installing first means the gate then sees it and
// still fails honestly if the shim could not be put in place.
installWebSocketStreamShim();

// Also before the gate, and for the same kind of reason: a page carried over a deploy will fail on
// its first lazy route, and it should recover by reloading rather than by showing a MIME-type error
// nobody can act on. Installed early so the very first navigation after a deploy is covered.
installStaleBuildRecovery(isWeb);

// Browser translation rewrites text nodes under Vue; without this the next list insert crashes.
if (isWeb) installTranslatedDomGuard();

// Whether this page is allowed to run the app at all — an old browser or a phone gets a screen of
// its own instead. Decided here, before any of the work below, because none of it would help.
//
// Never under Skathi: the gate asks for WebGPU, Workers, a service worker, WASM and AudioWorklet,
// none of which the app needs there, and then draws its refusal through innerHTML, into a window
// that has no document. The result is a blank window. Skathi's client-gap.md §4, "skip
// evaluateBootGate()".
const bootBlock = import.meta.env.SK || isSk ? null : evaluateBootGate();

// The browser build has no OS window behind it to tint, so the "materials" the desktop app asks
// Windows for are emulated in CSS off this class. Set before first paint so nothing flashes flat.
if (isWeb) document.documentElement.classList.add("argon-web");

export { i18n };
const pinia = createPinia();
const app = createApp(App);
app.use(i18n);

// Catch errors the <ErrorBoundary> can't (async, event handlers, watchers).
// Set before initSentry so Sentry's Vue handler chains to this one.
app.config.errorHandler = (err, _instance, info) => {
  console.error(`[vue:errorHandler] ${info}`, err);
};

initSentry(app, router);
app.use(router);
app.use(pinia);
app.use(MotionPlugin);
app.use(createEmojix({ registerComponents: false }) as unknown as Plugin);
initializeEmojix();

if (bootBlock) {
  renderBootGate(bootBlock);
} else {
  // The saved language is fetched before the first paint so the app never flashes English; the
  // bundle is small and cached, and a failed fetch just leaves the English fallback in place.
  void ensureLocale(readPersistedValue<string>("locale", "en"))
    .catch(() => undefined)
    .then(() => {
      app.mount("#app");
      // Media caching is an optimisation, not a dependency — the app is already running by the time
      // it installs, and everything it would have served still resolves over the network without it.
      void initMediaCache();
    });
}

// Argon Console Branding
const argonSvg = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M114.54,88.82c5.35-2.75,9.96-6.72,13.46-11.53c-4.67-3.14-9.86-5.56-15.4-7.09c0.01-24.5-6.29-48.6-18.25-69.73c-7.96,8.45-14.3,18.49-18.62,29.31c-7.66-1.22-15.65-1.06-23.27,0.31C48.13,19.15,41.74,9.02,33.71,0.47C21.76,21.62,15.45,45.7,15.46,70.2c-5.54,1.53-10.73,3.95-15.4,7.09c3.49,4.82,8.1,8.78,13.46,11.53c-3.64,2.85-6.74,6.37-9.14,10.33c5.87,4.32,12.67,7.48,20.05,9.09c19.68,25.4,59.51,25.41,79.2,0c7.38-1.61,14.18-4.78,20.05-9.09C121.28,95.19,118.18,91.68,114.54,88.82z M23.7,68.22c0,0,4.13-2.07,12.4-2.07c8.27,0,19.64,11.37,19.64,11.37s-8.27,6.2-19.64,9.3C32.11,87.91,26.8,77.52,23.7,68.22z M64,98.19c-5.71,0-10.33-4.13-10.33-12.4c1.04-0.35,2.16-0.62,3.3-0.85l3,6.02l1.21-6.61c1.9-0.14,3.84-0.14,5.75,0.01l1.22,6.65l3.01-6.05c1.1,0.23,2.17,0.49,3.18,0.82C74.33,94.05,69.71,98.19,64,98.19z M92.99,86.03c-11.37-3.1-19.63-9.3-19.63-9.3s11.37-11.37,19.63-11.37s12.4,2.07,12.4,2.07C102.29,76.73,96.98,87.12,92.99,86.03z" fill="#3B82F6"/></svg>`)}`;

console.log(
  `%c %c %c ARGON %c v${__ARGON_BUILD__.version}${__ARGON_BUILD__.dirty ? "*" : ""} %c ${__ARGON_BUILD__.branch} @ ${__ARGON_BUILD__.commit} %c`,
  `background: url('${argonSvg}') no-repeat center center / contain; padding: 20px 24px; margin-right: 4px;`,
  `background: transparent; padding: 0;`,
  `background: linear-gradient(135deg, #3B82F6, #8B5CF6); color: #fff; font-size: 18px; font-weight: 900; padding: 8px 16px; border-radius: 6px 0 0 6px; text-shadow: 0 2px 4px rgba(0,0,0,0.3); letter-spacing: 3px;`,
  `background: #1e293b; color: #60A5FA; font-size: 12px; font-weight: 600; padding: 10px 12px; border-right: 1px solid #334155;`,
  `background: #1e293b; color: #A78BFA; font-size: 12px; font-weight: 600; padding: 10px 12px; border-radius: 0 6px 6px 0;`,
  `background: transparent;`
);

console.log(
  `%c✦ Build %c${__ARGON_BUILD__.builtAt}%c ✦ Environment %c${import.meta.env.MODE}%c ✦`,
  `color: #64748b; font-size: 11px;`,
  `color: #38BDF8; font-size: 11px; font-weight: bold;`,
  `color: #64748b; font-size: 11px;`,
  `color: #34D399; font-size: 11px; font-weight: bold;`,
  `color: #64748b; font-size: 11px;`
);

console.log(
  `%c🔗 https://argon.gl %c— Made with 💙`,
  `color: #60A5FA; font-size: 11px; font-weight: bold;`,
  `color: #94A3B8; font-size: 11px;`
);
