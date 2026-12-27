import { getBangkokDateIso } from '../../shared/data/listings';
import type { Language } from '../../shared/i18n/language';
import type { StudioSchedule } from '../services/studioScheduleService';
import { isSessionOpen } from './bookingSessionSelection';
import {
  formatDayMonth,
  formatDayRange,
  formatListingPriceLabel,
  parseIsoDate,
  toIsoDate,
} from '../../shared/utils/format';
import { addDays } from './scheduleWindows';

const MAX_MONTHS = 3;
const MAX_YEARS_AHEAD = 2;

// Bangkok dates, both ends included
export interface ScheduleRange {
  from: string;
  to: string;
}

export interface ScheduleDay {
  dateIso: string;
  label: string;
  sessions: {
    id: string;
    time: string;
    title: string;
    // As Discover shows it
    price: string;
    full: boolean;
  }[];
}

// The read can be older than a Session's start, so this checks again
export function upcomingSessions(schedule: StudioSchedule, now: Date) {
  return schedule.listings
    .flatMap((listing) =>
      (listing.sessions ?? []).map((session) => ({ listing, session })),
    )
    .filter(
      ({ session }) =>
        session.status !== 'cancelled' &&
        Date.parse(session.startsAt) > now.getTime(),
    )
    .sort(
      (a, b) =>
        Date.parse(a.session.startsAt) - Date.parse(b.session.startsAt) ||
        a.listing.title.localeCompare(b.listing.title),
    );
}

export function groupScheduleDays(
  schedule: StudioSchedule,
  range: ScheduleRange,
  language: Language,
  now: Date,
): ScheduleDay[] {
  const days = new Map<string, ScheduleDay>();
  for (const { listing, session } of upcomingSessions(schedule, now)) {
    const { dateIso } = session;
    if (dateIso < range.from || dateIso > range.to) continue;
    let day = days.get(dateIso);
    if (!day) {
      day = {
        dateIso,
        label: formatDayMonth(dateIso, language),
        sessions: [],
      };
      days.set(dateIso, day);
    }
    day.sessions.push({
      id: session.id,
      time: session.startTime,
      title: listing.title,
      price: formatListingPriceLabel(listing, language),
      full: !isSessionOpen(session),
    });
  }
  return [...days.values()];
}

function endOfMonth(dateIso: string): string {
  const [year, month] = dateIso.split('-').map(Number);
  return toIsoDate(year, month - 1, new Date(year, month, 0).getDate());
}

// The rest of this month, or the next month that has a Session
export function defaultScheduleRange(
  schedule: StudioSchedule,
  now: Date,
): ScheduleRange {
  const today = getBangkokDateIso(now);
  const next = upcomingSessions(schedule, now)[0]?.session.dateIso;
  const from =
    next && next.slice(0, 7) > today.slice(0, 7)
      ? `${next.slice(0, 7)}-01`
      : today;
  return { from, to: endOfMonth(from) };
}

export function maxScheduleEnd(from: string): string {
  const [year, month, day] = from.split('-').map(Number);
  const target = month - 1 + MAX_MONTHS;
  const lastDay = new Date(year, target + 1, 0).getDate();
  const end = new Date(year, target, Math.min(day, lastDay));
  const iso = toIsoDate(end.getFullYear(), end.getMonth(), end.getDate());
  // A shorter month already ends the range early
  return day > lastDay ? iso : addDays(iso, -1);
}

export function isDate(value: string | undefined): value is string {
  return Boolean(
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) && parseIsoDate(value),
  );
}

// A far year, such as 9999, breaks the date arithmetic
export function maxScheduleStart(today: string): string {
  return `${Number(today.slice(0, 4)) + MAX_YEARS_AHEAD}-12-31`;
}

// From is not in the past, To is not before From, and the range is at most 3 months
export function clampScheduleRange(
  picked: Partial<ScheduleRange>,
  fallback: ScheduleRange,
  today: string,
): ScheduleRange {
  const wanted = isDate(picked.from) ? picked.from : fallback.from;
  const latest = maxScheduleStart(today);
  const from = wanted < today ? today : wanted > latest ? latest : wanted;
  const max = maxScheduleEnd(from);
  const end = isDate(picked.to) ? picked.to : fallback.to;
  return { from, to: end < from ? from : end > max ? max : end };
}

// The first dates stay as filled when the screen opened, until all of them are past
export function resolveScheduleRange(
  schedule: StudioSchedule,
  picked: Partial<ScheduleRange>,
  openedAt: Date,
  now: Date,
): ScheduleRange {
  const today = getBangkokDateIso(now);
  const opened = defaultScheduleRange(schedule, openedAt);
  const fallback =
    opened.to < today ? defaultScheduleRange(schedule, now) : opened;
  return clampScheduleRange(picked, fallback, today);
}

// When a Session starts or the Bangkok date changes, whichever comes first
export function nextScheduleChange(
  schedule: StudioSchedule,
  now: Date,
): number {
  const tomorrow = addDays(getBangkokDateIso(now), 1);
  const next = upcomingSessions(schedule, now)[0]?.session.startsAt;
  return Math.min(
    Date.parse(`${tomorrow}T00:00:00+07:00`),
    next ? Date.parse(next) : Infinity,
  );
}

export function buildScheduleText({
  studioName,
  range,
  days,
  url,
  language,
  labels,
}: {
  studioName: string;
  range: ScheduleRange;
  days: ScheduleDay[];
  url: string;
  language: Language;
  labels: { full: string; book: string };
}): string {
  const blocks = days.map((day) =>
    [
      day.label,
      ...day.sessions.map(
        ({ time, title, full }) =>
          `${time} ${title}${full ? ` (${labels.full})` : ''}`,
      ),
    ].join('\n'),
  );
  return [
    `${studioName} · ${formatDayRange(range.from, range.to, language)}`,
    ...blocks,
    `${labels.book}: ${url}`,
  ].join('\n\n');
}
