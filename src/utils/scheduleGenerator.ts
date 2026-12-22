import { getBangkokDateIso } from '../data/listings';
import type {
  HostSessionInput,
  ListingScheduleConfig,
  MonthlyKind,
  MonthlyMonthsAhead,
  NthWeekdayOrdinal,
  ScheduleMode,
  WeeklyWindowPreset,
} from '../types';

export const SCHEDULE_PRESET_TIMES = [
  '09:00',
  '10:00',
  '14:00',
  '16:00',
  '17:30',
  '19:30',
] as const;

export const WEEKDAY_PILLS: Array<{ value: number; short: string }> = [
  { value: 1, short: 'Mon' },
  { value: 2, short: 'Tue' },
  { value: 3, short: 'Wed' },
  { value: 4, short: 'Thu' },
  { value: 5, short: 'Fri' },
  { value: 6, short: 'Sat' },
  { value: 0, short: 'Sun' },
];

export const WEEKLY_WINDOW_OPTIONS: Array<{
  value: WeeklyWindowPreset;
  label: string;
  days?: number;
}> = [
  { value: '2w', label: 'Next 2 weeks', days: 14 },
  { value: '4w', label: 'Next 4 weeks', days: 28 },
  { value: '8w', label: 'Next 8 weeks', days: 56 },
  { value: 'custom', label: 'Custom dates' },
];

export const MONTHLY_WINDOW_OPTIONS: Array<{
  value: MonthlyMonthsAhead;
  label: string;
}> = [
  { value: 2, label: '2 months' },
  { value: 3, label: '3 months' },
  { value: 6, label: '6 months' },
];

export const NTH_WEEK_OPTIONS: Array<{
  value: NthWeekdayOrdinal;
  label: string;
}> = [
  { value: 1, label: '1st' },
  { value: 2, label: '2nd' },
  { value: 3, label: '3rd' },
  { value: 4, label: '4th' },
  { value: -1, label: 'Last' },
];

const MAX_RANGE_DAYS = 366;

export function parseYmd(
  iso: string,
): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return { year: y, month: m - 1, day: d };
}

export function formatYmd(
  year: number,
  monthIndex: number,
  day: number,
): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function daysInMonthUtc(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function addDaysYmd(iso: string, days: number): string {
  const parsed = parseYmd(iso);
  if (!parsed) return iso;
  const d = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + days));
  return formatYmd(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export function getWeekdayYmd(iso: string): number {
  const parsed = parseYmd(iso);
  if (!parsed) return 0;
  return new Date(Date.UTC(parsed.year, parsed.month, parsed.day)).getUTCDay();
}

export function normalizeTimeHHmm(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^\d{2}:\d{2}$/.test(trimmed)) return null;
  const [hh, mm] = trimmed.split(':').map(Number);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return trimmed;
}

export function normalizeTimeList(
  times: readonly string[] | undefined,
): string[] {
  if (!Array.isArray(times)) return [];
  const unique = new Set<string>();
  for (const raw of times) {
    const valid = normalizeTimeHHmm(raw);
    if (valid) unique.add(valid);
  }
  return [...unique].sort();
}

export function formatDurationHoursLabel(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '2 hrs';
  if (hours < 1) {
    return `${Math.round(hours * 60)} mins`;
  }
  if (hours === 1) return '1 hr';
  return `${Number.isInteger(hours) ? hours : Number(hours.toFixed(1))} hrs`;
}

function bangkokStartMs(dateIso: string, time: string): number {
  return new Date(`${dateIso}T${time}:00+07:00`).getTime();
}

function addMonthsInclusiveEnd(startIso: string, monthsAhead: number): string {
  const parsed = parseYmd(startIso);
  if (!parsed) return startIso;
  const totalMonths = parsed.year * 12 + parsed.month + monthsAhead;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  if (parsed.day === 1) {
    const prevTotal = totalMonths - 1;
    const prevYear = Math.floor(prevTotal / 12);
    const prevMonth = prevTotal % 12;
    return formatYmd(prevYear, prevMonth, daysInMonthUtc(prevYear, prevMonth));
  }
  const clampedDay = Math.min(
    parsed.day - 1,
    daysInMonthUtc(targetYear, targetMonth),
  );
  return formatYmd(targetYear, targetMonth, clampedDay);
}

export function resolveWeeklyDateRange(
  config: Pick<ListingScheduleConfig, 'windowPreset' | 'startDate' | 'endDate'>,
  todayIso: string,
): { startDate: string; endDate: string } {
  const preset = config.windowPreset;
  if (preset === '2w') {
    return { startDate: todayIso, endDate: addDaysYmd(todayIso, 13) };
  }
  if (preset === '4w') {
    return { startDate: todayIso, endDate: addDaysYmd(todayIso, 27) };
  }
  if (preset === '8w') {
    return { startDate: todayIso, endDate: addDaysYmd(todayIso, 55) };
  }
  if (preset === 'custom') {
    const startValid =
      config.startDate && parseYmd(config.startDate)
        ? config.startDate
        : todayIso;
    const endValid =
      config.endDate && parseYmd(config.endDate)
        ? config.endDate
        : addDaysYmd(startValid, 27);
    if (endValid < startValid) {
      return { startDate: startValid, endDate: startValid };
    }
    const maxEnd = addDaysYmd(startValid, MAX_RANGE_DAYS);
    return {
      startDate: startValid,
      endDate: endValid > maxEnd ? maxEnd : endValid,
    };
  }
  // Legacy recurring rows without windowPreset fall back to explicit dates or 4 weeks
  if (
    config.startDate &&
    parseYmd(config.startDate) &&
    config.endDate &&
    parseYmd(config.endDate)
  ) {
    const end =
      config.endDate < config.startDate ? config.startDate : config.endDate;
    const maxEnd = addDaysYmd(config.startDate, MAX_RANGE_DAYS);
    return {
      startDate: config.startDate,
      endDate: end > maxEnd ? maxEnd : end,
    };
  }
  return { startDate: todayIso, endDate: addDaysYmd(todayIso, 27) };
}

export function resolveMonthlyDateRange(
  config: Pick<ListingScheduleConfig, 'monthsAhead' | 'startDate' | 'endDate'>,
  todayIso: string,
): { startDate: string; endDate: string } {
  const months: MonthlyMonthsAhead =
    config.monthsAhead === 2 ||
    config.monthsAhead === 3 ||
    config.monthsAhead === 6
      ? config.monthsAhead
      : 3;
  const start = todayIso;
  const end = addMonthsInclusiveEnd(start, months);
  return { startDate: start, endDate: end };
}

export function applyFixedDatesTimes(
  current: Record<string, string[]>,
  selectedDates: readonly string[],
  times: readonly string[],
): Record<string, string[]> {
  const validTimes = normalizeTimeList(times);
  if (selectedDates.length === 0 || validTimes.length === 0) {
    return current;
  }
  const next: Record<string, string[]> = { ...current };
  for (const dateIso of selectedDates) {
    if (!parseYmd(dateIso)) continue;
    const merged = new Set([...(next[dateIso] ?? []), ...validTimes]);
    next[dateIso] = [...merged].sort();
  }
  return next;
}

export function generateWeeklySessionTimes(
  config: ListingScheduleConfig,
  now: Date = new Date(),
): Record<string, string[]> {
  const daysSet = new Set(
    (config.daysOfWeek ?? []).filter(
      (d) => Number.isInteger(d) && d >= 0 && d <= 6,
    ),
  );
  const times = normalizeTimeList(config.times);
  if (daysSet.size === 0 || times.length === 0) return {};

  const excludedSet = new Set(config.excludedDates ?? []);
  const todayIso = getBangkokDateIso(now);
  const { startDate, endDate } = resolveWeeklyDateRange(config, todayIso);
  const effectiveStart = startDate < todayIso ? todayIso : startDate;
  if (endDate < effectiveStart) return {};

  const nowMs = now.getTime();
  const result: Record<string, string[]> = {};
  let cursor = effectiveStart;
  for (let i = 0; i <= MAX_RANGE_DAYS && cursor <= endDate; i++) {
    if (!excludedSet.has(cursor) && daysSet.has(getWeekdayYmd(cursor))) {
      const futureTimes = times.filter(
        (t) => bangkokStartMs(cursor, t) >= nowMs,
      );
      if (futureTimes.length > 0) {
        result[cursor] = futureTimes;
      }
    }
    cursor = addDaysYmd(cursor, 1);
  }
  return result;
}

function resolveNthWeekdayInMonth(
  year: number,
  monthIndex: number,
  nthWeek: NthWeekdayOrdinal,
  weekday: number,
): string | null {
  const totalDays = daysInMonthUtc(year, monthIndex);
  if (nthWeek === -1) {
    const lastWeekday = new Date(
      Date.UTC(year, monthIndex, totalDays),
    ).getUTCDay();
    const offset = (lastWeekday - weekday + 7) % 7;
    return formatYmd(year, monthIndex, totalDays - offset);
  }
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const offset = (weekday - firstWeekday + 7) % 7;
  const day = 1 + offset + (nthWeek - 1) * 7;
  if (day > totalDays) return null;
  return formatYmd(year, monthIndex, day);
}

export function generateMonthlySessionTimes(
  config: ListingScheduleConfig,
  now: Date = new Date(),
): Record<string, string[]> {
  const times = normalizeTimeList(config.times);
  if (times.length === 0) return {};

  const kind: MonthlyKind =
    config.monthlyKind === 'nth_weekday' ? 'nth_weekday' : 'day_of_month';
  const todayIso = getBangkokDateIso(now);
  const { startDate, endDate } = resolveMonthlyDateRange(config, todayIso);
  const startParsed = parseYmd(startDate);
  const endParsed = parseYmd(endDate);
  if (!startParsed || !endParsed || endDate < startDate) return {};

  const nowMs = now.getTime();
  const result: Record<string, string[]> = {};
  const startMonthIndex = startParsed.year * 12 + startParsed.month;
  const endMonthIndex = endParsed.year * 12 + endParsed.month;

  for (let m = startMonthIndex; m <= endMonthIndex; m++) {
    const year = Math.floor(m / 12);
    const monthIndex = m % 12;
    let candidateIso: string | null = null;

    if (kind === 'day_of_month') {
      const dom = Math.round(Number(config.dayOfMonth) || 0);
      if (dom >= 1 && dom <= daysInMonthUtc(year, monthIndex)) {
        candidateIso = formatYmd(year, monthIndex, dom);
      }
    } else {
      const nthWeek: NthWeekdayOrdinal =
        config.nthWeek === 1 ||
        config.nthWeek === 2 ||
        config.nthWeek === 3 ||
        config.nthWeek === 4 ||
        config.nthWeek === -1
          ? config.nthWeek
          : 1;
      const weekday =
        typeof config.weekday === 'number' &&
        Number.isInteger(config.weekday) &&
        config.weekday >= 0 &&
        config.weekday <= 6
          ? config.weekday
          : 6;
      candidateIso = resolveNthWeekdayInMonth(
        year,
        monthIndex,
        nthWeek,
        weekday,
      );
    }

    if (!candidateIso || candidateIso < startDate || candidateIso > endDate) {
      continue;
    }

    const futureTimes = times.filter(
      (t) => bangkokStartMs(candidateIso, t) >= nowMs,
    );
    if (futureTimes.length > 0) {
      result[candidateIso] = futureTimes;
    }
  }

  return result;
}

export function generateScheduleSessionTimes(
  config: ListingScheduleConfig,
  now: Date = new Date(),
): Record<string, string[]> {
  if (config.mode === 'weekly' || config.mode === 'recurring') {
    return generateWeeklySessionTimes(config, now);
  }
  if (config.mode === 'monthly') {
    return generateMonthlySessionTimes(config, now);
  }
  return {};
}

export function mergeBookedSessions(
  generated: Record<string, string[]>,
  existing: Record<string, string[]>,
  bookedCountsBySessionTime: Record<string, number>,
  lockedKeys: ReadonlySet<string> = new Set(),
): Record<string, string[]> {
  const merged: Record<string, Set<string>> = {};

  for (const [dateIso, times] of Object.entries(generated)) {
    if (!parseYmd(dateIso) || !Array.isArray(times)) continue;
    for (const rawTime of times) {
      const time = normalizeTimeHHmm(rawTime);
      if (!time) continue;
      merged[dateIso] ??= new Set<string>();
      merged[dateIso].add(time);
    }
  }

  const preserveIfBooked = (dateIso: string, time: string) => {
    const key = `${dateIso}|${time}`;
    if ((bookedCountsBySessionTime[key] ?? 0) > 0 || lockedKeys.has(key)) {
      merged[dateIso] ??= new Set<string>();
      merged[dateIso].add(time);
    }
  };

  for (const [dateIso, times] of Object.entries(existing)) {
    if (!parseYmd(dateIso) || !Array.isArray(times)) continue;
    for (const rawTime of times) {
      const time = normalizeTimeHHmm(rawTime);
      if (time) preserveIfBooked(dateIso, time);
    }
  }

  for (const [key, count] of Object.entries(bookedCountsBySessionTime)) {
    if (count <= 0) continue;
    const [dateIso, time] = key.split('|');
    if (dateIso && time && parseYmd(dateIso) && normalizeTimeHHmm(time)) {
      preserveIfBooked(dateIso, time);
    }
  }

  const result: Record<string, string[]> = {};
  for (const dateIso of Object.keys(merged).sort()) {
    const sorted = [...merged[dateIso]].sort();
    if (sorted.length > 0) {
      result[dateIso] = sorted;
    }
  }
  return result;
}

export function materializeHostSessions(
  sessionTimes: Record<string, string[]>,
  durationHours: number,
  capacity: number,
): HostSessionInput[] {
  const safeDuration = Math.min(8, Math.max(0.5, Number(durationHours) || 2));
  const safeCapacity = Math.min(
    30,
    Math.max(1, Math.round(Number(capacity) || 8)),
  );
  const durationMs = Math.round(safeDuration * 60) * 60 * 1000;
  const results: HostSessionInput[] = [];
  const seenKeys = new Set<string>();

  for (const dateIso of Object.keys(sessionTimes).sort()) {
    if (!parseYmd(dateIso)) continue;
    const times = normalizeTimeList(sessionTimes[dateIso]);
    for (const time of times) {
      const key = `${dateIso}|${time}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const start = new Date(`${dateIso}T${time}:00+07:00`);
      if (Number.isNaN(start.getTime())) continue;
      const end = new Date(start.getTime() + durationMs);

      results.push({
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        capacity: safeCapacity,
        status: 'open',
      });
    }
  }

  return results;
}

export function resolveScheduleMode(
  mode: ListingScheduleConfig['mode'],
): ScheduleMode {
  if (mode === 'weekly' || mode === 'recurring') return 'weekly';
  if (mode === 'monthly') return 'monthly';
  return 'fixed';
}

export function normalizeScheduleConfigForEditor(
  raw?: ListingScheduleConfig | null,
  now: Date = new Date(),
): ListingScheduleConfig {
  const todayIso = getBangkokDateIso(now);
  if (!raw || typeof raw !== 'object') {
    return { mode: 'fixed' };
  }
  const mode = resolveScheduleMode(raw.mode);
  const times = normalizeTimeList(raw.times);

  if (mode === 'weekly') {
    const daysOfWeek = Array.isArray(raw.daysOfWeek)
      ? [
          ...new Set(
            raw.daysOfWeek.filter(
              (d) => Number.isInteger(d) && d >= 0 && d <= 6,
            ),
          ),
        ].sort((a, b) => a - b)
      : [];
    const windowPreset: WeeklyWindowPreset =
      raw.windowPreset === '2w' ||
      raw.windowPreset === '4w' ||
      raw.windowPreset === '8w' ||
      raw.windowPreset === 'custom'
        ? raw.windowPreset
        : raw.startDate && raw.endDate
          ? 'custom'
          : '4w';
    const range = resolveWeeklyDateRange(
      { windowPreset, startDate: raw.startDate, endDate: raw.endDate },
      todayIso,
    );
    return {
      mode: 'weekly',
      daysOfWeek,
      times,
      windowPreset,
      startDate: range.startDate,
      endDate: range.endDate,
      ...(typeof raw.capacity === 'number' ? { capacity: raw.capacity } : {}),
    };
  }

  if (mode === 'monthly') {
    const monthlyKind: MonthlyKind =
      raw.monthlyKind === 'nth_weekday' ? 'nth_weekday' : 'day_of_month';
    const dayOfMonth =
      typeof raw.dayOfMonth === 'number' &&
      Number.isInteger(raw.dayOfMonth) &&
      raw.dayOfMonth >= 1 &&
      raw.dayOfMonth <= 31
        ? raw.dayOfMonth
        : 1;
    const nthWeek: NthWeekdayOrdinal =
      raw.nthWeek === 1 ||
      raw.nthWeek === 2 ||
      raw.nthWeek === 3 ||
      raw.nthWeek === 4 ||
      raw.nthWeek === -1
        ? raw.nthWeek
        : 1;
    const weekday =
      typeof raw.weekday === 'number' &&
      Number.isInteger(raw.weekday) &&
      raw.weekday >= 0 &&
      raw.weekday <= 6
        ? raw.weekday
        : 6;
    const monthsAhead: MonthlyMonthsAhead =
      raw.monthsAhead === 2 || raw.monthsAhead === 3 || raw.monthsAhead === 6
        ? raw.monthsAhead
        : 3;
    const range = resolveMonthlyDateRange({ monthsAhead }, todayIso);
    return {
      mode: 'monthly',
      monthlyKind,
      dayOfMonth,
      nthWeek,
      weekday,
      times,
      monthsAhead,
      startDate: range.startDate,
      endDate: range.endDate,
      ...(typeof raw.capacity === 'number' ? { capacity: raw.capacity } : {}),
    };
  }

  return {
    mode: 'fixed',
    ...(times.length > 0 ? { times } : {}),
    ...(typeof raw.capacity === 'number' ? { capacity: raw.capacity } : {}),
  };
}

export function sanitizeScheduleConfigForSave(
  raw: ListingScheduleConfig | null | undefined,
  capacity: number,
  now: Date = new Date(),
): ListingScheduleConfig {
  const safeCapacity = Math.min(
    30,
    Math.max(1, Math.round(Number(capacity) || 8)),
  );
  const normalized = normalizeScheduleConfigForEditor(raw, now);

  if (normalized.mode === 'weekly') {
    return {
      mode: 'weekly',
      daysOfWeek: normalized.daysOfWeek ?? [],
      times: normalized.times ?? [],
      windowPreset: normalized.windowPreset ?? '4w',
      startDate: normalized.startDate,
      endDate: normalized.endDate,
      capacity: safeCapacity,
    };
  }

  if (normalized.mode === 'monthly') {
    const monthlyKind: MonthlyKind =
      normalized.monthlyKind === 'nth_weekday' ? 'nth_weekday' : 'day_of_month';
    return {
      mode: 'monthly',
      monthlyKind,
      ...(monthlyKind === 'day_of_month'
        ? { dayOfMonth: normalized.dayOfMonth ?? 1 }
        : {
            nthWeek: normalized.nthWeek ?? 1,
            weekday: normalized.weekday ?? 6,
          }),
      times: normalized.times ?? [],
      monthsAhead: normalized.monthsAhead ?? 3,
      startDate: normalized.startDate,
      endDate: normalized.endDate,
      capacity: safeCapacity,
    };
  }

  return {
    mode: 'fixed',
    capacity: safeCapacity,
  };
}
