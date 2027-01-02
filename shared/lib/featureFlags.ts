// Every flag the app reads. /api/flags returns only these keys, so other PostHog flags never reach the browser.
export const FEATURE_FLAG_KEYS = [
  'ai-schedule-import',
  'slip-check',
  'thai-language',
  'line-sign-in',
  'facebook-sign-in',
  'venue-pin',
] as const;

export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

export type FeatureFlags = Record<FeatureFlagKey, boolean>;

export function allFlagsOff(): FeatureFlags {
  return Object.fromEntries(
    FEATURE_FLAG_KEYS.map((key) => [key, false]),
  ) as FeatureFlags;
}

export function isFeatureFlagKey(value: string): value is FeatureFlagKey {
  return (FEATURE_FLAG_KEYS as readonly string[]).includes(value);
}

// Anything but a literal true is off, so a malformed answer can never turn a feature on
export function readFeatureFlags(value: unknown): FeatureFlags {
  const flags = allFlagsOff();
  if (typeof value !== 'object' || value === null) return flags;
  const record = value as Record<string, unknown>;
  for (const key of FEATURE_FLAG_KEYS) {
    flags[key] = record[key] === true;
  }
  return flags;
}
