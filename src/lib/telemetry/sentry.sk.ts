/**
 * Sentry under Skathi, `@argon/sentry` in a Skathi build (client/sk.config.json "aliases"). Events go
 * through the host's outbox; the host adds the device, GPU, runtime, breadcrumbs and the session.
 * Only the Skathi bundler reads this file, so the app's typecheck leaves it out.
 */
import { init, setTags } from "@skathi-native/sentry";
import { vueIntegration } from "@skathi-native/sentry/vue";
import type { App } from "vue";
import type { Router } from "vue-router";
import {
  SENTRY_BUILD_TAGS,
  SENTRY_DSN,
  SENTRY_IGNORE_ERRORS,
  SENTRY_TUNNEL,
  trimMetricAttributes,
} from "./sentryConfig";

export { captureFeedback, metrics, setTag, setUser } from "@skathi-native/sentry";

export function initSentry(app: App, router: Router): void {
  init({
    dsn: SENTRY_DSN,
    tunnel: SENTRY_TUNNEL,
    environment: import.meta.env.ARGON_SENTRY_ENV ?? import.meta.env.MODE,
    release: __ARGON_BUILD__.version,
    integrations: [vueIntegration({ app, router })],
    beforeSendMetric: trimMetricAttributes,
    normalizeDepth: 5,
    maxBreadcrumbs: 50,
    ignoreErrors: SENTRY_IGNORE_ERRORS,
  });
  setTags(SENTRY_BUILD_TAGS);
}
