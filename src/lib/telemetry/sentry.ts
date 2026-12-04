/**
 * Sentry for the web build, imported as `@argon/sentry`. A Skathi build gets ./sentry.sk.ts under
 * that name instead (client/sk.config.json "aliases"), so the browser SDK never reaches it.
 */
import * as Sentry from "@sentry/vue";
import type { App } from "vue";
import type { Router } from "vue-router";
import { isWeb } from "@/lib/platform";
import {
  SENTRY_BUILD_TAGS,
  SENTRY_DSN,
  SENTRY_IGNORE_ERRORS,
  SENTRY_TUNNEL,
  trimMetricAttributes,
} from "./sentryConfig";

export { captureFeedback, metrics, setTag, setUser } from "@sentry/vue";

// Per-fingerprint budget for Sentry events: at most this many identical messages per window.
const EVENT_BUDGET = 5;
const EVENT_WINDOW_MS = 60_000;
const eventCounts = new Map<string, { windowStart: number; count: number }>();
function isRateLimited(event: Sentry.ErrorEvent): boolean {
  const first = event.exception?.values?.[0];
  const key = `${first?.type ?? event.level ?? ""}:${first?.value ?? event.message ?? ""}`.slice(0, 200);
  if (!key.trim()) return false;
  const now = Date.now();
  const slot = eventCounts.get(key);
  if (!slot || now - slot.windowStart > EVENT_WINDOW_MS) {
    if (eventCounts.size > 200) eventCounts.clear();
    eventCounts.set(key, { windowStart: now, count: 1 });
    return false;
  }
  slot.count++;
  return slot.count > EVENT_BUDGET;
}

export function initSentry(app: App, router: Router): void {
  Sentry.init({
    app,
    dsn: SENTRY_DSN,
    integrations: [
      Sentry.browserTracingIntegration({ router }),
      Sentry.replayIntegration({
        maskAllText: false,
        mask: [".privacy-mask"],
        blockAllMedia: true,
        maskAllInputs: true,
      }),
      Sentry.captureConsoleIntegration({
        levels: ["error"],
      }),
      Sentry.contextLinesIntegration(),
      Sentry.httpClientIntegration(),
      Sentry.feedbackIntegration({
        colorScheme: "dark",
        autoInject: false,
      }),
      Sentry.createSentryPiniaPlugin({
        attachPiniaState: false,
        addBreadcrumbs: false,
        actionTransformer: () => null,
        stateTransformer: () => null,
      }),
    ],
    // Product metrics (Sentry.metrics.count/gauge/distribution). The catalogue and the rules for
    // names and attributes live in src/lib/telemetry/metrics.ts — go through it, never call
    // Sentry.metrics directly. Environment/release/user are attached by the SDK.
    enableMetrics: true,
    beforeSendMetric: trimMetricAttributes,
    // Sampled, not exhaustive: a full trace per session and a Session Replay of every session kept a
    // live span tree plus an rrweb DOM mirror and mutation buffer in every renderer for as long as it
    // ran. Errors still get a replay every time (replaysOnErrorSampleRate below).
    tracesSampleRate: import.meta.env.DEV ? 0 : 0.15,
    tracePropagationTargets: ["localhost", /^https:\/\/.*\.argon\.gl/],
    replaysSessionSampleRate: import.meta.env.DEV ? 0 : 0.03,
    // Any on-error rate above zero puts every unsampled session into rrweb's buffer mode: a DOM
    // mirror, a document-wide MutationObserver, a compression worker round-trip per event and a
    // Range per selection change, all session long, so that the last minute can be sent on an error.
    // The desktop app lives for days; it keeps only the sampled sessions. The web build is short-lived
    // and keeps the on-error replays.
    replaysOnErrorSampleRate: isWeb ? 1.0 : 0,
    environment: import.meta.env.MODE,
    release: __ARGON_BUILD__.version,
    enabled: true,
    normalizeDepth: 5,
    maxBreadcrumbs: 50,
    attachStacktrace: false,
    beforeSend(event) {
      if (event.request?.headers) {
        delete event.request.headers["Authorization"];
        delete event.request.headers["Cookie"];
      }
      // A failing loop (an event handler that throws per realtime event, say) must not become an
      // event per iteration: the same message is let through a few times a minute, then dropped.
      if (isRateLimited(event)) return null;
      return event;
    },
    ignoreErrors: SENTRY_IGNORE_ERRORS,
    tunnel: SENTRY_TUNNEL,
  });
  Sentry.setTags(SENTRY_BUILD_TAGS);
}
