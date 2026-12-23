import english from '../i18n/locales/en/notifications';
import type { Language } from '../i18n/language';
import {
  formatReviewDate,
  formatStudioTimestamp,
  formatTimeAgo,
} from './format';

export interface NotificationItem {
  id: string;
  event: string;
  createdAt: string;
  readAt: string | null;
  listingTitle: string | null;
  sessionStartsAt: string | null;
  studioName: string | null;
  hasBookingLink: boolean;
  hasStudioLink: boolean;
  bookingId: string | null;
  studioId: string | null;
  listingSlug: string | null;
  sessionId: string | null;
}

export interface NotificationText {
  title: string;
  detail: string | null;
}

const EVENT_TITLES: Record<string, string> = english.events;

const STUDIO_EVENTS = new Set(['host_approved', 'host_rejected']);

export function buildNotificationText(
  item: NotificationItem,
  language: Language,
): NotificationText {
  const title = EVENT_TITLES[item.event];
  if (!title) return { title: english.fallback, detail: null };

  if (STUDIO_EVENTS.has(item.event)) {
    const name = item.studioName?.trim();
    return {
      title,
      detail: name || (item.hasStudioLink ? null : english.missing),
    };
  }

  const parts = [
    item.listingTitle?.trim() || null,
    item.sessionStartsAt
      ? formatStudioTimestamp(item.sessionStartsAt, language)
      : null,
  ].filter((part): part is string => Boolean(part) && part !== '—');
  if (parts.length === 0) {
    return { title, detail: item.hasBookingLink ? null : english.missing };
  }
  return { title, detail: parts.join(' · ') };
}

export function formatRelativeTime(
  iso: string,
  language: Language,
  now: Date = new Date(),
): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = Math.max(0, Math.floor((now.getTime() - then) / 1000));
  if (seconds < 60) return formatTimeAgo('now', 0, language);
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return formatTimeAgo('minutes', minutes, language);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return formatTimeAgo('hours', hours, language);
  const days = Math.floor(hours / 24);
  if (days < 7) return formatTimeAgo('days', days, language);
  return formatReviewDate(iso, language);
}

export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? '9+' : String(Math.floor(count));
}
