import { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Lock,
  Plus,
  Repeat,
  X,
} from 'lucide-react';
import { getBangkokDateIso } from '../../data/listings';
import type {
  ListingScheduleConfig,
  MonthlyKind,
  MonthlyMonthsAhead,
  NthWeekdayOrdinal,
  ScheduleMode,
  WeeklyWindowPreset,
} from '../../types';
import { formatDateShort } from '../../utils/format';
import {
  countSessionKeys,
  describePassedTime,
  findPassedSessionTime,
} from '../../utils/listingForm';
import {
  applyFixedDatesTimes,
  daysInMonthUtc,
  formatYmd,
  generateMonthlySessionTimes,
  generateScheduleSessionTimes,
  generateWeeklySessionTimes,
  mergeBookedSessions,
  MONTHLY_WINDOW_OPTIONS,
  normalizeScheduleConfigForEditor,
  normalizeTimeHHmm,
  NTH_WEEK_OPTIONS,
  parseYmd,
  resolveScheduleMode,
  resolveWeeklyDateRange,
  SCHEDULE_PRESET_TIMES,
  WEEKDAY_PILLS,
  WEEKLY_WINDOW_OPTIONS,
} from '../../utils/scheduleGenerator';

const CALENDAR_WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MODE_TABS: Array<{ id: ScheduleMode; label: string }> = [
  { id: 'fixed', label: 'Fixed Dates' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

function parseYearMonth(iso: string): { year: number; month: number } {
  const parsed = parseYmd(iso);
  if (parsed) return { year: parsed.year, month: parsed.month };
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

interface RoundTimePickerProps {
  title: string;
  selectedTimes: string[];
  onToggleTime: (time: string) => void;
  onAddCustomTime: (time: string) => void;
  badgeText?: string;
}

function RoundTimePicker({
  title,
  selectedTimes,
  onToggleTime,
  onAddCustomTime,
  badgeText,
}: RoundTimePickerProps) {
  const [customTime, setCustomTime] = useState('11:00');
  const [timeError, setTimeError] = useState<string | null>(null);

  const customAddedTimes = useMemo(
    () =>
      selectedTimes.filter(
        (t) => !(SCHEDULE_PRESET_TIMES as readonly string[]).includes(t),
      ),
    [selectedTimes],
  );

  const handleAdd = () => {
    setTimeError(null);
    const valid = normalizeTimeHHmm(customTime);
    if (!valid) {
      setTimeError('Use HH:MM format (e.g. 11:30).');
      return;
    }
    if (selectedTimes.includes(valid)) {
      setTimeError(`${valid} is already selected.`);
      return;
    }
    onAddCustomTime(valid);
  };

  return (
    <div className="rounded-3xl border border-border bg-secondary/45 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-foreground">
          <Clock size={14} className="text-muted-foreground" />
          <span>{title}</span>
        </div>
        {badgeText && (
          <span className="rounded-full bg-brand/25 px-2 py-0.5 text-[10px] font-extrabold text-brand-foreground">
            {badgeText}
          </span>
        )}
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {SCHEDULE_PRESET_TIMES.map((time) => {
          const active = selectedTimes.includes(time);
          return (
            <button
              key={time}
              type="button"
              onClick={() => {
                setTimeError(null);
                onToggleTime(time);
              }}
              aria-pressed={active}
              className={`inline-flex items-center justify-center rounded-2xl border py-2 text-[13px] font-bold transition active:scale-95 ${
                active
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              {time}
            </button>
          );
        })}
      </div>

      {customAddedTimes.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {customAddedTimes.map((time) => (
            <button
              key={time}
              type="button"
              onClick={() => onToggleTime(time)}
              aria-label={`Remove custom time ${time}`}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--ink)] bg-[var(--ink)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink-foreground)] transition active:scale-95"
            >
              <span>{time}</span>
              <X size={11} strokeWidth={2.5} />
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 flex items-center gap-2">
        <input
          type="time"
          value={customTime}
          onChange={(e) => {
            setCustomTime(e.target.value);
            setTimeError(null);
          }}
          aria-label="Custom start time"
          className="min-w-0 flex-1 rounded-2xl border border-border bg-white px-3.5 py-2 text-[13px] font-semibold text-foreground focus:border-ink focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex shrink-0 items-center gap-1 rounded-2xl border border-ink bg-card px-3.5 py-2 text-[12px] font-bold text-foreground transition hover:bg-ink hover:text-ink-foreground active:scale-95"
        >
          <Plus size={14} />
          <span>Add</span>
        </button>
      </div>

      {timeError && (
        <p
          role="alert"
          className="mt-1.5 text-[11px] font-semibold text-destructive"
        >
          {timeError}
        </p>
      )}
    </div>
  );
}

const NO_LOCKED_SESSIONS: ReadonlySet<string> = new Set();

interface SessionBuilderProps {
  sessionTimes: Record<string, string[]>;
  scheduleConfig: ListingScheduleConfig;
  onChange: (
    sessionTimes: Record<string, string[]>,
    scheduleConfig: ListingScheduleConfig,
  ) => void;
  /** Optional map of `${dateIso}|${time}` -> booked seat count to protect booked sessions */
  bookedCountsBySessionTime?: Record<string, number>;
  /** `${dateIso}|${time}` of saved Sessions that have started: shown, never changed */
  lockedSessionKeys?: ReadonlySet<string>;
  /** Apply refuses a new time in the past */
  refusePassedTimes?: boolean;
  error?: string;
}

export function SessionBuilder({
  sessionTimes,
  scheduleConfig,
  onChange,
  bookedCountsBySessionTime = {},
  lockedSessionKeys = NO_LOCKED_SESSIONS,
  refusePassedTimes = false,
  error,
}: SessionBuilderProps) {
  const todayIso = useMemo(() => getBangkokDateIso(), []);
  const activeMode = resolveScheduleMode(scheduleConfig.mode);
  const normalizedConfig = useMemo(
    () => normalizeScheduleConfigForEditor(scheduleConfig),
    [scheduleConfig],
  );

  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [batchTimes, setBatchTimes] = useState<string[]>(() =>
    normalizedConfig.mode === 'fixed' && normalizedConfig.times?.length
      ? normalizedConfig.times
      : [],
  );
  const [calendarMonth, setCalendarMonth] = useState<{
    year: number;
    month: number;
  }>(() => {
    const firstKey = Object.keys(sessionTimes)
      .filter((d) => (sessionTimes[d]?.length ?? 0) > 0)
      .sort()[0];
    return parseYearMonth(firstKey ?? todayIso);
  });
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const getBookedCount = (dateIso: string, time: string): number =>
    bookedCountsBySessionTime[`${dateIso}|${time}`] ?? 0;
  const isLocked = (dateIso: string, time: string): boolean =>
    lockedSessionKeys.has(`${dateIso}|${time}`);

  const bookedRoundsCount = useMemo(() => {
    let count = 0;
    for (const [dateIso, times] of Object.entries(sessionTimes)) {
      for (const t of times ?? []) {
        const key = `${dateIso}|${t}`;
        if (
          (bookedCountsBySessionTime[key] ?? 0) > 0 &&
          !lockedSessionKeys.has(key)
        ) {
          count += 1;
        }
      }
    }
    return count;
  }, [sessionTimes, bookedCountsBySessionTime, lockedSessionKeys]);

  const calendarCells = useMemo(() => {
    const { year, month } = calendarMonth;
    const firstDayOffset =
      (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
    const totalDays = daysInMonthUtc(year, month);
    const cells: Array<{ day: number | null; iso?: string }> = [];
    for (let i = 0; i < firstDayOffset; i++) {
      cells.push({ day: null });
    }
    for (let day = 1; day <= totalDays; day++) {
      cells.push({ day, iso: formatYmd(year, month, day) });
    }
    return cells;
  }, [calendarMonth]);

  const activeDateEntries = useMemo(() => {
    return Object.entries(sessionTimes)
      .filter(([, times]) => Array.isArray(times) && times.length > 0)
      .sort(([a], [b]) => a.localeCompare(b));
  }, [sessionTimes]);

  const totalSessions = useMemo(
    () => activeDateEntries.reduce((sum, [, times]) => sum + times.length, 0),
    [activeDateEntries],
  );

  const pastSessions = countSessionKeys(sessionTimes, lockedSessionKeys);
  // Dates the Host can still change come first, so past ones do not fill the list
  const orderedDateEntries = [...activeDateEntries].sort(
    (a, b) =>
      Number(a[1].every((t) => isLocked(a[0], t))) -
      Number(b[1].every((t) => isLocked(b[0], t))),
  );
  const visibleDateEntries = showAllSessions
    ? orderedDateEntries
    : orderedDateEntries.slice(0, 6);

  const handleModeSwitch = (nextMode: ScheduleMode) => {
    if (nextMode === activeMode) return;
    setActionError(null);
    const nextConfig = normalizeScheduleConfigForEditor({
      ...normalizedConfig,
      mode: nextMode,
    });
    if (nextMode === 'fixed') {
      const preserved = mergeBookedSessions(
        {},
        sessionTimes,
        bookedCountsBySessionTime,
        lockedSessionKeys,
      );
      onChange(preserved, nextConfig);
      return;
    }
    const generated = generateScheduleSessionTimes(nextConfig);
    const merged = mergeBookedSessions(
      generated,
      sessionTimes,
      bookedCountsBySessionTime,
      lockedSessionKeys,
    );
    onChange(merged, nextConfig);
  };

  // --- Fixed Dates handlers ---
  const toggleDateSelection = (iso: string) => {
    setActionError(null);
    setSelectedDates((prev) =>
      prev.includes(iso)
        ? prev.filter((d) => d !== iso)
        : [...prev, iso].sort(),
    );
  };

  const toggleBatchTime = (time: string) => {
    setActionError(null);
    setBatchTimes((prev) =>
      prev.includes(time)
        ? prev.filter((t) => t !== time)
        : [...prev, time].sort(),
    );
  };

  const handleApplyFixedDates = () => {
    setActionError(null);
    if (selectedDates.length === 0 || batchTimes.length === 0) return;
    if (refusePassedTimes) {
      const passed = findPassedSessionTime(
        applyFixedDatesTimes({}, selectedDates, batchTimes),
        new Set(
          Object.entries(sessionTimes).flatMap(([dateIso, times]) =>
            times.map((time) => `${dateIso}|${time}`),
          ),
        ),
      );
      if (passed) {
        setActionError(describePassedTime(passed.dateIso, passed.time));
        return;
      }
    }
    const nextSessionTimes = applyFixedDatesTimes(
      sessionTimes,
      selectedDates,
      batchTimes,
    );
    onChange(nextSessionTimes, { ...normalizedConfig, mode: 'fixed' });
    setSelectedDates([]);
  };

  // --- Weekly handlers ---
  const applyWeeklyConfig = (patch: Partial<ListingScheduleConfig>) => {
    setActionError(null);
    const base = normalizeScheduleConfigForEditor({
      ...normalizedConfig,
      mode: 'weekly',
      ...patch,
    });
    const generated = generateWeeklySessionTimes(base);
    const merged = mergeBookedSessions(
      generated,
      sessionTimes,
      bookedCountsBySessionTime,
      lockedSessionKeys,
    );
    onChange(merged, base);
  };

  const toggleWeeklyDay = (dayVal: number) => {
    const current = normalizedConfig.daysOfWeek ?? [];
    const next = current.includes(dayVal)
      ? current.filter((d) => d !== dayVal)
      : [...current, dayVal].sort((a, b) => a - b);
    applyWeeklyConfig({ daysOfWeek: next });
  };

  const toggleWeeklyTime = (time: string) => {
    const current = normalizedConfig.times ?? [];
    const next = current.includes(time)
      ? current.filter((t) => t !== time)
      : [...current, time].sort();
    applyWeeklyConfig({ times: next });
  };

  const handleWeeklyWindowChange = (preset: WeeklyWindowPreset) => {
    const range = resolveWeeklyDateRange(
      {
        windowPreset: preset,
        startDate: normalizedConfig.startDate,
        endDate: normalizedConfig.endDate,
      },
      todayIso,
    );
    applyWeeklyConfig({
      windowPreset: preset,
      startDate: range.startDate,
      endDate: range.endDate,
    });
  };

  // --- Monthly handlers ---
  const applyMonthlyConfig = (patch: Partial<ListingScheduleConfig>) => {
    setActionError(null);
    const base = normalizeScheduleConfigForEditor({
      ...normalizedConfig,
      mode: 'monthly',
      ...patch,
    });
    const generated = generateMonthlySessionTimes(base);
    const merged = mergeBookedSessions(
      generated,
      sessionTimes,
      bookedCountsBySessionTime,
      lockedSessionKeys,
    );
    onChange(merged, base);
  };

  const toggleMonthlyTime = (time: string) => {
    const current = normalizedConfig.times ?? [];
    const next = current.includes(time)
      ? current.filter((t) => t !== time)
      : [...current, time].sort();
    applyMonthlyConfig({ times: next });
  };

  // --- Individual session/date removal ---
  const handleRemoveRound = (dateIso: string, time: string) => {
    setActionError(null);
    if (isLocked(dateIso, time)) return;
    const bookedCount = getBookedCount(dateIso, time);
    if (bookedCount > 0) {
      setActionError(
        `Cannot remove ${time} on ${formatDateShort(dateIso)} — ${bookedCount} ${
          bookedCount === 1 ? 'seat is' : 'seats are'
        } already booked.`,
      );
      return;
    }
    const existing = sessionTimes[dateIso] ?? [];
    const nextTimes = existing.filter((t) => t !== time);
    const nextSessionTimes = { ...sessionTimes };
    if (nextTimes.length === 0) {
      delete nextSessionTimes[dateIso];
    } else {
      nextSessionTimes[dateIso] = nextTimes;
    }
    onChange(nextSessionTimes, normalizedConfig);
  };

  const handleRemoveDate = (dateIso: string) => {
    setActionError(null);
    const times = sessionTimes[dateIso] ?? [];
    const lockedTimes = times.filter((t) => isLocked(dateIso, t));
    const bookedTimes = times.filter(
      (t) => !isLocked(dateIso, t) && getBookedCount(dateIso, t) > 0,
    );
    if (bookedTimes.length > 0) {
      setActionError(
        `Cannot clear ${formatDateShort(dateIso)} — ${bookedTimes.join(', ')} already has booked guests.`,
      );
      return;
    }
    const nextSessionTimes = { ...sessionTimes };
    if (lockedTimes.length > 0) {
      nextSessionTimes[dateIso] = lockedTimes;
    } else {
      delete nextSessionTimes[dateIso];
    }
    onChange(nextSessionTimes, normalizedConfig);
  };

  const shiftMonth = (delta: number) => {
    setCalendarMonth((prev) => {
      const d = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  };

  const activeMonthLabel = `${MONTHS_LONG[calendarMonth.month]} ${calendarMonth.year}`;

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Schedule mode"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-secondary/60 p-1"
      >
        {MODE_TABS.map((tab) => {
          const active = activeMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleModeSwitch(tab.id)}
              className={`rounded-xl px-2 py-2 text-[12px] font-bold transition ${
                active
                  ? 'bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeMode === 'fixed' && (
        <div className="space-y-3">
          <div className="rounded-3xl border border-border bg-card p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-white text-foreground transition hover:bg-secondary active:scale-95"
              >
                <ChevronLeft size={14} />
              </button>
              <div className="flex items-center gap-1.5">
                <Calendar size={13} className="text-muted-foreground" />
                <span className="text-[13px] font-bold text-foreground">
                  {activeMonthLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-white text-foreground transition hover:bg-secondary active:scale-95"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {CALENDAR_WEEKDAYS.map((wd) => (
                <span
                  key={wd}
                  className="text-[10px] font-semibold tracking-wider text-muted-foreground"
                >
                  {wd}
                </span>
              ))}
            </div>

            <div
              aria-label="Month calendar"
              className="mt-2 grid grid-cols-7 gap-1"
            >
              {calendarCells.map((cell, idx) => {
                if (cell.day === null || !cell.iso) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }

                const iso = cell.iso;
                const count = sessionTimes[iso]?.length ?? 0;
                const hasBookedOnDate = (sessionTimes[iso] ?? []).some(
                  (t) => getBookedCount(iso, t) > 0,
                );
                const isSelected = selectedDates.includes(iso);
                const isPastLocked =
                  iso < todayIso &&
                  (sessionTimes[iso] ?? []).some((t) => isLocked(iso, t));
                const isPast = iso < todayIso && (count === 0 || isPastLocked);

                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={isPast}
                    onClick={() => toggleDateSelection(iso)}
                    aria-label={
                      isPastLocked
                        ? `${formatDateShort(iso)}, past, locked`
                        : formatDateShort(iso)
                    }
                    aria-pressed={isSelected}
                    className={`relative flex h-9 flex-col items-center justify-center rounded-xl border text-[12px] font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ${
                      isSelected
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                        : count > 0
                          ? 'border-[var(--ink)]/35 bg-white text-foreground hover:border-[var(--ink)]/60'
                          : 'border-transparent bg-transparent text-foreground/85 hover:border-[var(--ink)]/30 hover:bg-white'
                    }`}
                  >
                    <span className="leading-none">{cell.day}</span>
                    {count > 0 && (
                      <span
                        className={`mt-0.5 h-1 w-1 rounded-full ${
                          isSelected
                            ? 'bg-[var(--brand)]'
                            : hasBookedOnDate
                              ? 'bg-amber-500'
                              : 'bg-success'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 text-[11px]">
              <span className="font-semibold text-muted-foreground">
                {selectedDates.length === 0
                  ? 'Tap 1 or more dates on the calendar'
                  : `${selectedDates.length} ${
                      selectedDates.length === 1 ? 'date' : 'dates'
                    } selected`}
              </span>
              {selectedDates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDates([])}
                  className="font-bold text-foreground underline-offset-2 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <RoundTimePicker
            title="Round start times"
            selectedTimes={batchTimes}
            onToggleTime={toggleBatchTime}
            onAddCustomTime={toggleBatchTime}
            badgeText={
              batchTimes.length > 0
                ? `${batchTimes.length} selected`
                : undefined
            }
          />

          <button
            type="button"
            disabled={selectedDates.length === 0 || batchTimes.length === 0}
            onClick={handleApplyFixedDates}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[var(--ink)] bg-[var(--ink)] px-4 py-3 text-[13px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={15} />
            <span>
              {selectedDates.length === 0 || batchTimes.length === 0
                ? 'Select dates & times to apply'
                : `Apply ${batchTimes.length} ${
                    batchTimes.length === 1 ? 'round' : 'rounds'
                  } to ${selectedDates.length} ${
                    selectedDates.length === 1 ? 'date' : 'dates'
                  }`}
            </span>
          </button>
        </div>
      )}

      {activeMode === 'weekly' && (
        <div className="space-y-3">
          <div className="rounded-3xl border border-border bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-foreground">
                <Repeat size={14} className="text-muted-foreground" />
                <span>Active weekdays</span>
              </span>
              {(normalizedConfig.daysOfWeek?.length ?? 0) > 0 && (
                <span className="rounded-full bg-brand/25 px-2 py-0.5 text-[10px] font-extrabold text-brand-foreground">
                  {normalizedConfig.daysOfWeek?.length} days/wk
                </span>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-7 gap-1">
              {WEEKDAY_PILLS.map((day) => {
                const active = (normalizedConfig.daysOfWeek ?? []).includes(
                  day.value,
                );
                return (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() => toggleWeeklyDay(day.value)}
                    aria-pressed={active}
                    className={`rounded-xl border py-2 text-[11px] font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

          <RoundTimePicker
            title="Daily round times"
            selectedTimes={normalizedConfig.times ?? []}
            onToggleTime={toggleWeeklyTime}
            onAddCustomTime={toggleWeeklyTime}
            badgeText={
              (normalizedConfig.times?.length ?? 0) > 0
                ? `${normalizedConfig.times?.length} / day`
                : undefined
            }
          />

          <div className="rounded-3xl border border-border bg-card p-3.5">
            <span className="block text-[13px] font-bold text-foreground">
              Booking window
            </span>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {WEEKLY_WINDOW_OPTIONS.map((opt) => {
                const active = normalizedConfig.windowPreset === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleWeeklyWindowChange(opt.value)}
                    aria-pressed={active}
                    className={`rounded-2xl border px-3 py-2 text-[12px] font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {normalizedConfig.windowPreset === 'custom' && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label
                    htmlFor="weekly-start-date"
                    className="block text-[11px] font-semibold text-muted-foreground"
                  >
                    Start date
                  </label>
                  <input
                    id="weekly-start-date"
                    type="date"
                    min={todayIso}
                    value={normalizedConfig.startDate ?? todayIso}
                    onChange={(e) =>
                      applyWeeklyConfig({
                        windowPreset: 'custom',
                        startDate: e.target.value,
                      })
                    }
                    className="mt-1 w-full min-w-0 rounded-2xl border border-border bg-white px-2.5 py-2 text-[12px] font-semibold text-foreground focus:border-ink focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="weekly-end-date"
                    className="block text-[11px] font-semibold text-muted-foreground"
                  >
                    End date
                  </label>
                  <input
                    id="weekly-end-date"
                    type="date"
                    min={normalizedConfig.startDate ?? todayIso}
                    value={normalizedConfig.endDate ?? todayIso}
                    onChange={(e) =>
                      applyWeeklyConfig({
                        windowPreset: 'custom',
                        endDate: e.target.value,
                      })
                    }
                    className="mt-1 w-full min-w-0 rounded-2xl border border-border bg-white px-2.5 py-2 text-[12px] font-semibold text-foreground focus:border-ink focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeMode === 'monthly' && (
        <div className="space-y-3">
          <div className="rounded-3xl border border-border bg-card p-3.5 space-y-3">
            <span className="block text-[13px] font-bold text-foreground">
              Monthly pattern
            </span>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'day_of_month', label: 'Day of month' },
                  { id: 'nth_weekday', label: 'Nth weekday' },
                ] as Array<{ id: MonthlyKind; label: string }>
              ).map((kind) => {
                const active = normalizedConfig.monthlyKind === kind.id;
                return (
                  <button
                    key={kind.id}
                    type="button"
                    onClick={() => applyMonthlyConfig({ monthlyKind: kind.id })}
                    aria-pressed={active}
                    className={`rounded-2xl border px-3 py-2 text-[12px] font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {kind.label}
                  </button>
                );
              })}
            </div>

            {normalizedConfig.monthlyKind === 'day_of_month' ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="monthly-day-of-month"
                    className="text-[12px] font-semibold text-muted-foreground"
                  >
                    Day of every month (1–31)
                  </label>
                  <input
                    id="monthly-day-of-month"
                    type="number"
                    min={1}
                    max={31}
                    value={normalizedConfig.dayOfMonth ?? 1}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      if (Number.isNaN(raw)) return;
                      const clamped = Math.min(
                        31,
                        Math.max(1, Math.round(raw)),
                      );
                      applyMonthlyConfig({ dayOfMonth: clamped });
                    }}
                    className="w-20 appearance-none rounded-2xl border border-border bg-white px-3 py-1.5 text-center text-[14px] font-bold text-foreground focus:border-ink focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                </div>
                {(normalizedConfig.dayOfMonth ?? 1) >= 29 && (
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Shorter months without day {normalizedConfig.dayOfMonth} are
                    skipped automatically.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-5 gap-1.5">
                  {NTH_WEEK_OPTIONS.map((opt) => {
                    const active = normalizedConfig.nthWeek === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          applyMonthlyConfig({
                            nthWeek: opt.value as NthWeekdayOrdinal,
                          })
                        }
                        aria-pressed={active}
                        className={`rounded-xl border py-2 text-[11px] font-bold transition active:scale-95 ${
                          active
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                            : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAY_PILLS.map((day) => {
                    const active = normalizedConfig.weekday === day.value;
                    return (
                      <button
                        key={day.value}
                        type="button"
                        onClick={() =>
                          applyMonthlyConfig({ weekday: day.value })
                        }
                        aria-pressed={active}
                        className={`rounded-xl border py-2 text-[11px] font-bold transition active:scale-95 ${
                          active
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                            : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <RoundTimePicker
            title="Monthly round times"
            selectedTimes={normalizedConfig.times ?? []}
            onToggleTime={toggleMonthlyTime}
            onAddCustomTime={toggleMonthlyTime}
            badgeText={
              (normalizedConfig.times?.length ?? 0) > 0
                ? `${normalizedConfig.times?.length} / day`
                : undefined
            }
          />

          <div className="rounded-3xl border border-border bg-card p-3.5">
            <span className="block text-[13px] font-bold text-foreground">
              Booking window
            </span>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {MONTHLY_WINDOW_OPTIONS.map((opt) => {
                const active = normalizedConfig.monthsAhead === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      applyMonthlyConfig({
                        monthsAhead: opt.value as MonthlyMonthsAhead,
                      })
                    }
                    aria-pressed={active}
                    className={`rounded-2xl border px-2 py-2 text-[12px] font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {actionError && (
        <p role="alert" className="text-[12px] font-semibold text-destructive">
          {actionError}
        </p>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Scheduled sessions
          </span>
          <span className="text-[12px] font-bold text-foreground">
            {totalSessions} {totalSessions === 1 ? 'session' : 'sessions'}{' '}
            across {activeDateEntries.length}{' '}
            {activeDateEntries.length === 1 ? 'day' : 'days'}
            {pastSessions > 0 && ` (${pastSessions} past)`}
          </span>
        </div>

        {bookedRoundsCount > 0 && (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-[11.5px] font-semibold text-amber-950">
            <Lock size={13} className="shrink-0 text-amber-700" />
            <span>
              {bookedRoundsCount}{' '}
              {bookedRoundsCount === 1 ? 'round has' : 'rounds have'} booked
              seats and {bookedRoundsCount === 1 ? 'is' : 'are'} locked.
            </span>
          </div>
        )}

        {pastSessions > 0 && (
          <p className="text-[11.5px] font-medium text-muted-foreground">
            Past sessions are locked. Saving does not change them.
          </p>
        )}

        {activeDateEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-secondary/40 px-4 py-3 text-center text-[12px] text-muted-foreground">
            {activeMode === 'fixed'
              ? 'Select dates on the calendar, pick round times, and tap Apply.'
              : activeMode === 'weekly'
                ? 'Pick active weekdays and daily round times above to generate sessions.'
                : 'Pick a monthly pattern and round times above to generate sessions.'}
          </div>
        ) : (
          <div className="space-y-2">
            {visibleDateEntries.map(([dateIso, times]) => {
              const openTimes = times.filter((t) => !isLocked(dateIso, t));
              const allLocked = openTimes.length === 0;
              const hasAnyBooked = openTimes.some(
                (t) => getBookedCount(dateIso, t) > 0,
              );
              return (
                <div
                  key={dateIso}
                  className={`flex items-center justify-between gap-2 rounded-2xl border border-border px-3.5 py-2.5 ${
                    allLocked ? 'bg-secondary/40' : 'bg-card'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span
                      className={`block text-[13px] font-bold ${
                        allLocked ? 'text-muted-foreground' : 'text-foreground'
                      }`}
                    >
                      {formatDateShort(dateIso)}
                    </span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {times.map((t) => {
                        const bookedCount = getBookedCount(dateIso, t);
                        if (isLocked(dateIso, t)) {
                          return (
                            <span
                              key={`${dateIso}-${t}`}
                              title="Past session, locked"
                              className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-[11px] font-bold text-muted-foreground"
                            >
                              <Lock size={9} aria-hidden="true" />
                              <span>{t}</span>
                              <span className="sr-only">
                                , past session, locked
                              </span>
                            </span>
                          );
                        }
                        return (
                          <span
                            key={`${dateIso}-${t}`}
                            className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground"
                          >
                            <span>{t}</span>
                            {bookedCount > 0 ? (
                              <span
                                title={`${bookedCount} booked`}
                                className="inline-flex items-center gap-0.5 rounded-full bg-brand/30 px-1.5 py-0.5 text-[10px] font-extrabold text-brand-foreground"
                              >
                                <Lock size={9} />
                                {bookedCount}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRemoveRound(dateIso, t)}
                                aria-label={`Remove ${t} on ${formatDateShort(dateIso)}`}
                                className="rounded-full p-0.5 text-muted-foreground transition hover:bg-destructive/15 hover:text-destructive"
                              >
                                <X size={11} strokeWidth={2.5} />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {!allLocked && !hasAnyBooked && (
                    <button
                      type="button"
                      onClick={() => handleRemoveDate(dateIso)}
                      aria-label={`Clear all sessions on ${formatDateShort(dateIso)}`}
                      className="shrink-0 rounded-full p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-destructive"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              );
            })}

            {activeDateEntries.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllSessions((v) => !v)}
                className="inline-flex w-full items-center justify-center gap-1 rounded-2xl border border-border bg-secondary/50 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary"
              >
                {showAllSessions ? (
                  <>
                    <ChevronUp size={14} />
                    <span>Show fewer days</span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={14} />
                    <span>
                      Show all {activeDateEntries.length} days ({totalSessions}{' '}
                      sessions)
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className="text-[12px] font-semibold text-destructive">{error}</p>
      )}
    </div>
  );
}
