// Property names that can hold personal data; dropped wherever they appear.
// "pathname" and the SDK's own "token" must pass, so the words need a boundary.
const BLOCKED_PREFIX = /(^|[^a-z])(email|phone|booking|slip|promptpay)/i;
const BLOCKED_WORD = /(^|[^a-z])(name|contact|note|line_?id)([^a-z]|$)/i;
const BLOCKED_CAMEL = /[a-z](Name|Email|Phone|Contact|Note|Booking)/;

function isBlockedKey(key: string): boolean {
  return (
    BLOCKED_PREFIX.test(key) ||
    BLOCKED_WORD.test(key) ||
    BLOCKED_CAMEL.test(key)
  );
}

const BOOKING_PATH = /\/booking\/[^/?#]+/g;

function cleanString(value: string): string {
  const stripped =
    /^https?:\/\//i.test(value) || value.startsWith('/')
      ? value.split(/[?#]/)[0]
      : value;
  return stripped.replace(BOOKING_PATH, '/booking/:id');
}

export function sanitizeUrl(url: string): string {
  return cleanString(url);
}

export function sanitizeProps<T>(value: T): T {
  if (typeof value === 'string') return cleanString(value) as T;
  if (Array.isArray(value)) return value.map((v) => sanitizeProps(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (isBlockedKey(key)) continue;
      out[key] = sanitizeProps(val);
    }
    return out as T;
  }
  return value;
}

interface CaptureLike {
  properties?: Record<string, unknown>;
  $set?: Record<string, unknown>;
  $set_once?: Record<string, unknown>;
}

// Runs on every outgoing event, so SDK-added URL fields are cleaned too
export function sanitizeCapture<T extends CaptureLike | null>(event: T): T {
  if (!event) return event;
  const next: CaptureLike = { ...event };
  for (const key of ['properties', '$set', '$set_once'] as const) {
    const part = event[key];
    if (part) next[key] = sanitizeProps(part);
  }
  return { ...event, ...next } as T;
}
