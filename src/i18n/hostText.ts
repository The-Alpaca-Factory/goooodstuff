import type { CancellationPolicy } from '../../shared/types';
import i18n, { registerMessages } from './i18n';
import host from '../../shared/i18n/locales/en/host';
import hostErrors from '../../shared/i18n/locales/en/hostErrors';

registerMessages(
  'host',
  host,
  () => import('../../shared/i18n/locales/th/host'),
);
registerMessages(
  'hostErrors',
  hostErrors,
  () => import('../../shared/i18n/locales/th/hostErrors'),
);

type ErrorKey = Exclude<keyof typeof hostErrors, 'general'>;

// Each English message is also the pattern that recognises it, with {{name}} for the parts that vary.
const PATTERNS = Object.entries(hostErrors)
  .filter(([key]) => key !== 'general')
  .map(([key, text]) => ({
    key: key as ErrorKey,
    fixed: text.replace(/\{\{\w+\}\}/g, '').length,
    pattern: new RegExp(
      `^${text
        .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
        .replace(/\{\{(\w+)\}\}/g, '(?<$1>.+?)')}$`,
    ),
  }))
  // The most exact pattern wins
  .sort((a, b) => b.fixed - a.fixed);

// Raw texts from Supabase and the browser that share one message
const ALIASES: Array<[RegExp, ErrorKey]> = [
  [/^Session not found or access denied$/, 'sessionNotFound'],
  [/^Authentication required|JWT expired|Auth session missing/, 'signInAgain'],
  [/^Forbidden: only the owning studio host can /, 'permission'],
  [/exceeded the maximum allowed size/, 'imageType'],
  [
    /Failed to fetch|^(TypeError: )?Load failed|NetworkError when/,
    'connection',
  ],
];

// The key comes from the message, so it cannot be typed
function errorMessage(key: ErrorKey, values: object = {}): string {
  const translator = i18n as unknown as {
    t(key: string, values: object): string;
  };
  return translator.t(`hostErrors:${key}`, values);
}

// Turns English text from a service, the database or a validator into the current language.
// An unknown text is never shown: it gives the fallback, else the general message.
export function hostErrorText(message: string, fallback?: string): string {
  const text = message.trim();
  for (const { key, pattern } of PATTERNS) {
    const match = pattern.exec(text);
    if (match) return errorMessage(key, { ...match.groups });
  }
  const alias = ALIASES.find(([pattern]) => pattern.test(text));
  if (alias) return errorMessage(alias[1]);
  return fallback ?? i18n.t('hostErrors:general');
}

const POLICY_KEYS = {
  non_refundable: 'nonRefundable',
  reschedule_48h: 'reschedule48h',
  free_24h: 'free24h',
} as const;

export function hostPolicyLabel(policy: CancellationPolicy): string {
  return i18n.t(`host:policy.${POLICY_KEYS[policy]}.label`);
}

export function hostPolicyHelper(policy: CancellationPolicy): string {
  return i18n.t(`host:policy.${POLICY_KEYS[policy]}.helper`);
}

export function hostDurationLabel(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) {
    return i18n.t('host:duration.hrs', { count: 2 });
  }
  if (hours < 1) {
    return i18n.t('host:duration.mins', { count: Math.round(hours * 60) });
  }
  if (hours === 1) return i18n.t('host:duration.hr');
  return i18n.t('host:duration.hrs', {
    count: Number.isInteger(hours) ? hours : Number(hours.toFixed(1)),
  });
}
