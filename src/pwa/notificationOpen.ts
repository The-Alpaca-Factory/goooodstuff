import { isNotificationKind } from '../../shared/pwa/notificationKinds';

// Reads the marker the service worker adds to the address when a User taps a notification (sw/push.ts)
const FROM_PARAM = 'from';
const KIND_PARAM = 'nk';

export interface NotificationOpen {
  kind: string;
  // The full address without the marker, so a reload does not count again; always on the same origin
  cleanUrl: string;
}

export function readNotificationOpen(
  href: string,
  origin: string,
): NotificationOpen | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  // A path like //host would otherwise read as another site
  if (url.origin !== origin) return null;
  if (url.searchParams.get(FROM_PARAM) !== 'notification') return null;
  const kind = url.searchParams.get(KIND_PARAM);
  url.searchParams.delete(FROM_PARAM);
  url.searchParams.delete(KIND_PARAM);
  return {
    kind: isNotificationKind(kind) ? kind : 'unknown',
    cleanUrl: url.href,
  };
}

let pending: string | null = null;

// Call before the router mounts: the router must never see the marker, or its links would put it back.
export function captureNotificationOpen(win: Window = window): void {
  const open = readNotificationOpen(win.location.href, win.location.origin);
  if (!open) return;
  pending = open.kind;
  try {
    win.history.replaceState(win.history.state, '', open.cleanUrl);
  } catch {
    // Analytics must never break the page
  }
}

// Handed out once, so a re-render or a second effect run cannot count the same tap twice
export function takeNotificationOpen(): string | null {
  const kind = pending;
  pending = null;
  return kind;
}

export function resetNotificationOpenForTests(): void {
  pending = null;
}
