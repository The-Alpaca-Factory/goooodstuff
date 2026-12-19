// Reads the marker the service worker adds to the address when a User taps a notification (sw/push.ts)
const FROM_PARAM = 'from';
const KIND_PARAM = 'nk';
const KIND_PATTERN = /^[a-z][a-z_]{0,31}$/;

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
    kind: kind && KIND_PATTERN.test(kind) ? kind : 'unknown',
    cleanUrl: url.href,
  };
}
