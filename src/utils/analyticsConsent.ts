import type { AnalyticsConsent } from '../../shared/types';

// Bump to ask everyone again after the analytics purpose changes
export const ANALYTICS_CONSENT_VERSION = 1;

// Old saved state, bad values and an older version all count as "not asked yet"
export function sanitizeAnalyticsConsent(
  raw: unknown,
): AnalyticsConsent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.choice !== 'accepted' && obj.choice !== 'declined') return null;
  if (obj.version !== ANALYTICS_CONSENT_VERSION) return null;
  if (typeof obj.at !== 'string' || Number.isNaN(Date.parse(obj.at))) {
    return null;
  }
  return { choice: obj.choice, at: obj.at, version: obj.version };
}

export function createAnalyticsConsent(
  accepted: boolean,
  now: Date = new Date(),
): AnalyticsConsent {
  return {
    choice: accepted ? 'accepted' : 'declined',
    at: now.toISOString(),
    version: ANALYTICS_CONSENT_VERSION,
  };
}

// The consent prompt shows only where analytics can run and no choice is saved
export function isConsentPromptOpen(
  analyticsEnabled: boolean,
  consent: AnalyticsConsent | null,
): boolean {
  return analyticsEnabled && !consent;
}

export function hasAnalyticsConsent(consent: AnalyticsConsent | null): boolean {
  return consent?.choice === 'accepted';
}
