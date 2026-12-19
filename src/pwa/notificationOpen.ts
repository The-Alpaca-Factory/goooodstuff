// Reads the marker the service worker adds to the address when a User taps a notification (sw/push.ts)
const FROM_PARAM = 'from';
const KIND_PARAM = 'nk';
const KIND_PATTERN = /^[a-z][a-z_]{0,31}$/;

export interface NotificationOpen {
  kind: string;
  // The address without the marker, so a reload or a shared link does not count again
  cleanUrl: string;
}

export function readNotificationOpen(href: string): NotificationOpen | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.searchParams.get(FROM_PARAM) !== 'notification') return null;
  const kind = url.searchParams.get(KIND_PARAM);
  url.searchParams.delete(FROM_PARAM);
  url.searchParams.delete(KIND_PARAM);
  return {
    kind: kind && KIND_PATTERN.test(kind) ? kind : 'unknown',
    cleanUrl: `${url.pathname}${url.search}${url.hash}`,
  };
}
