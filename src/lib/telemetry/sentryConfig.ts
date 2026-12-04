/** What the web and the Skathi Sentry setups share (./sentry.ts, ./sentry.sk.ts). */
export const SENTRY_DSN = "https://9d074ba73b580b47cdcc16adf72f523d@sentry.argon.gl/22";

/** Argon's API forwards envelopes to Sentry, so a network that blocks the Sentry host still reports. */
export const SENTRY_TUNNEL = "https://api.argon.gl/k";

export const SENTRY_IGNORE_ERRORS: (string | RegExp)[] = [
  /chrome-extension:/,
  /moz-extension:/,
  "NetworkError",
  "Failed to fetch",
  "ResizeObserver loop",
];

export const SENTRY_BUILD_TAGS: Record<string, string> = {
  branch: __ARGON_BUILD__.branch,
  "version.full": __ARGON_BUILD__.fullVersion,
  "version.build.time": __ARGON_BUILD__.builtAt,
  commit: __ARGON_BUILD__.commit,
};

interface MetricLike {
  attributes?: Record<string, unknown>;
}

/** Attributes are low-cardinality labels; anything that looks like free text is cut before it leaves the app. */
export function trimMetricAttributes<M extends MetricLike>(metric: M): M {
  if (metric.attributes) {
    for (const [key, value] of Object.entries(metric.attributes)) {
      if (typeof value === "string" && value.length > 64) metric.attributes[key] = value.slice(0, 64);
    }
  }
  return metric;
}
