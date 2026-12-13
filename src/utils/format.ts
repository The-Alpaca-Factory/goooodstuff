import type { SelectedBookingOption } from '../types';

export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
export function parseIsoDate(iso: string): Date | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day);
}

export function toIsoDate(
  year: number,
  monthIndex: number,
  day: number,
): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatPrice(amount: number): string {
  if (amount <= 0) return 'Free';
  return `฿${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatDateShort(iso: string): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  return `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatSessionBadge(dateIso: string, time: string): string {
  const d = parseIsoDate(dateIso);
  if (!d) return time;
  return `${WEEKDAYS_SHORT[d.getDay()]} ${time}`;
}

export function formatPartySummary(party: {
  adults: number;
  youths: number;
  selectedOptions?: SelectedBookingOption[];
}): string {
  const options = party.selectedOptions?.filter((o) => o.quantity > 0) ?? [];
  if (options.length > 0) {
    return options.map((o) => `${o.quantity} × ${o.name}`).join(', ');
  }
  const parts: string[] = [];
  if (party.adults > 0) {
    parts.push(`${party.adults} ${party.adults === 1 ? 'Adult' : 'Adults'}`);
  }
  if (party.youths > 0) {
    parts.push(`${party.youths} ${party.youths === 1 ? 'Youth' : 'Youths'}`);
  }
  return parts.join(', ') || '1 Adult';
}

// Thailand has no daylight saving, so a fixed +7 offset equals Asia/Bangkok and needs no Intl or browser locale
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

function parseInstant(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function bangkokDate(date: Date): string {
  const b = new Date(date.getTime() + BANGKOK_OFFSET_MS);
  return `${WEEKDAYS_SHORT[b.getUTCDay()]} ${b.getUTCDate()} ${MONTHS_SHORT[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}

function bangkokTime(date: Date): string {
  const b = new Date(date.getTime() + BANGKOK_OFFSET_MS);
  return `${String(b.getUTCHours()).padStart(2, '0')}:${String(b.getUTCMinutes()).padStart(2, '0')}`;
}

export function formatClockTime(iso?: string): string | null {
  if (!iso) return null;
  const date = parseInstant(iso);
  return date ? bangkokTime(date) : null;
}

export function formatReviewDate(iso: string): string {
  const date = parseInstant(iso);
  return date ? bangkokDate(date) : '';
}

export function formatStudioTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = parseInstant(iso);
  if (!date) return '—';
  return `${bangkokDate(date)}, ${bangkokTime(date)}`;
}
