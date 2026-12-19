// Pure rules for push messages, kept apart so unit tests can import them without a worker scope.

export const FALLBACK_TITLE = 'Goooodstuff';
export const FALLBACK_BODY = 'You have a new update.';
export const FALLBACK_TAG = 'general';

export interface PushDisplay {
  title: string;
  body: string;
  path: string;
  tag: string;
}

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim()
    ? value.trim().slice(0, max)
    : null;
}

// A push must always show something, or the browser warns the User; unreadable content gets the general text
export function parsePushText(raw: string | null | undefined): PushDisplay {
  let data: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      data = parsed as Record<string, unknown>;
    }
  } catch {
    // Unreadable content: the general text below
  }
  const title = text(data.title, 100);
  const body = text(data.body, 300);
  const readable = title !== null || body !== null;
  return {
    title: title ?? FALLBACK_TITLE,
    body: body ?? (readable ? '' : FALLBACK_BODY),
    path: typeof data.path === 'string' ? data.path : '/',
    tag: text(data.tag, 100) ?? FALLBACK_TAG,
  };
}

// Follows only an app path (starts with one slash). Any other link, such as another site, opens the start page.
export function resolveTapUrl(
  path: unknown,
  origin: string,
  base: string,
): string {
  const start = `${origin}${base}`;
  if (typeof path !== 'string' || !path.startsWith('/')) return start;
  if (path.startsWith('//') || path.includes('\\')) return start;
  try {
    const url = new URL(`${base.replace(/\/$/, '')}${path}`, origin);
    return url.origin === origin && url.pathname.startsWith(base)
      ? url.href
      : start;
  } catch {
    return start;
  }
}

// The page reads these two query values after a tap (src/pwa/notificationOpen.ts) and removes them from the address.
export const NOTIFICATION_PARAM = 'from';
export const NOTIFICATION_KIND_PARAM = 'nk';
const KIND_PATTERN = /^[a-z][a-z_]{0,31}$/;

// Only a plain kind name passes: it can never carry an ID, a ticket code or message text
export function parsePushKind(raw: string | null | undefined): string | null {
  try {
    const kind = (JSON.parse(raw ?? 'null') as { kind?: unknown } | null)?.kind;
    return typeof kind === 'string' && KIND_PATTERN.test(kind) ? kind : null;
  } catch {
    return null;
  }
}

export function withNotificationMarker(url: string, kind: unknown): string {
  const marked = new URL(url);
  marked.searchParams.set(NOTIFICATION_PARAM, 'notification');
  if (typeof kind === 'string' && KIND_PATTERN.test(kind)) {
    marked.searchParams.set(NOTIFICATION_KIND_PARAM, kind);
  }
  return marked.href;
}
