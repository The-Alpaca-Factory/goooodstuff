import { useLanguage } from '../../i18n/useLanguage';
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
import { getBangkokDateIso } from '../../../shared/data/listings';
import type {
  ListingScheduleConfig,
  MonthlyKind,
  MonthlyMonthsAhead,
  NthWeekdayOrdinal,
  ScheduleMode,
  WeeklyWindowPreset,
} from '../../../shared/types';
import {
  formatDateShort,
  formatMonthTitle,
  formatWeekday,
} from '../../../shared/utils/format';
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
  WEEKDAY_ORDER,
  WEEKLY_WINDOW_OPTIONS,
} from '../../utils/scheduleGenerator';
import { hostErrorText } from '../../i18n/hostText';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';

const MODE_TABS: ScheduleMode[] = ['fixed', 'weekly', 'monthly'];

const MONTHLY_KINDS = [
  { id: 'day_of_month', label: 'sb.dayOfMonthKind' },
  { id: 'nth_weekday', label: 'sb.nthKind' },
] as const satisfies ReadonlyArray<{ id: MonthlyKind; label: string }>;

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
  const { t } = useHostListingTranslation();
  const [customTime, setCustomTime] = useState('11:00');
  const [timeError, setTimeError] = useState<{
    key: 'sb.badTime' | 'sb.timeSelected';
    time: string;
  } | null>(null);

  const customAddedTimes = useMemo(
    () =>
      selectedTimes.filter(
        (time) => !(SCHEDULE_PRESET_TIMES as readonly string[]).includes(time),
      ),
    [selectedTimes],
  );

  const handleAdd = () => {
    setTimeError(null);
    const valid = normalizeTimeHHmm(customTime);
    if (!valid) {
      setTimeError({ key: 'sb.badTime', time: '' });
      return;
    }
    if (selectedTimes.includes(valid)) {
      setTimeError({ key: 'sb.timeSelected', time: valid });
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
              aria-label={t('sb.removeCustom', { time })}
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
          aria-label={t('sb.customStart')}
          className="min-w-0 flex-1 rounded-2xl border border-border bg-white px-3.5 py-2 text-[13px] font-semibold text-foreground focus:border-ink focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex shrink-0 items-center gap-1 rounded-2xl border border-ink bg-card px-3.5 py-2 text-[12px] font-bold text-foreground transition hover:bg-ink hover:text-ink-foreground active:scale-95"
        >
          <Plus size={14} />
          <span>{t('sb.add')}</span>
        </button>
      </div>

      {timeError && (
        <p
          role="alert"
          className="mt-1.5 text-[11px] font-semibold text-destructive"
        >
          {t(timeError.key, { time: timeError.time })}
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
  const language = useLanguage();
  const { t } = useHostListingTranslation();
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
  const [actionError, setActionError] = useState<
    | { kind: 'passed'; message: string }
    | { kind: 'booked'; dateIso: string; time: string; count: number }
    | { kind: 'bookedDate'; dateIso: string; times: string }
    | null
  >(null);

  const getBookedCount = (dateIso: string, time: string): number =>
    bookedCountsBySessionTime[`${dateIso}|${time}`] ?? 0;
  const isLocked = (dateIso: string, time: string): boolean =>
    lockedSessionKeys.has(`${dateIso}|${time}`);

  const bookedRoundsCount = useMemo(() => {
    let count = 0;
    for (const [dateIso, times] of Object.entries(sessionTimes)) {
      for (const time of times ?? []) {
        const key = `${dateIso}|${time}`;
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
      Number(a[1].every((time) => isLocked(a[0], time))) -
      Number(b[1].every((time) => isLocked(b[0], time))),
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
        ? prev.filter((other) => other !== time)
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
        setActionError({
          kind: 'passed',
          message: describePassedTime(passed.dateIso, passed.time),
        });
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
      ? current.filter((other) => other !== time)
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
      ? current.filter((other) => other !== time)
      : [...current, time].sort();
    applyMonthlyConfig({ times: next });
  };

  // --- Individual session/date removal ---
  const handleRemoveRound = (dateIso: string, time: string) => {
    setActionError(null);
    if (isLocked(dateIso, time)) return;
    const bookedCount = getBookedCount(dateIso, time);
    if (bookedCount > 0) {
      setActionError({ kind: 'booked', dateIso, time, count: bookedCount });
      return;
    }
    const existing = sessionTimes[dateIso] ?? [];
    const nextTimes = existing.filter((other) => other !== time);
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
    const lockedTimes = times.filter((time) => isLocked(dateIso, time));
    const bookedTimes = times.filter(
      (time) => !isLocked(dateIso, time) && getBookedCount(dateIso, time) > 0,
    );
    if (bookedTimes.length > 0) {
      setActionError({
        kind: 'bookedDate',
        dateIso,
        times: bookedTimes.join(', '),
      });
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

  const activeMonthLabel = formatMonthTitle(
    calendarMonth.year,
    calendarMonth.month,
    language,
  );

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label={t('sb.modeLabel')}
        className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-secondary/60 p-1"
      >
        {MODE_TABS.map((mode) => {
          const active = activeMode === mode;
          return (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleModeSwitch(mode)}
              className={`rounded-xl px-2 py-2 text-[12px] font-bold transition ${
                active
                  ? 'bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t(`sb.mode.${mode}`)}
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
                aria-label={t('sb.prevMonth')}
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
                aria-label={t('sb.nextMonth')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-white text-foreground transition hover:bg-secondary active:scale-95"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAY_ORDER.map((weekday) => (
                <span
                  key={weekday}
                  className="text-[10px] font-semibold tracking-wider text-muted-foreground"
                >
                  {formatWeekday(weekday, language).toUpperCase()}
                </span>
              ))}
            </div>

            <div
              aria-label={t('sb.calendar')}
              className="mt-2 grid grid-cols-7 gap-1"
            >
              {calendarCells.map((cell, idx) => {
                if (cell.day === null || !cell.iso) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }

                const iso = cell.iso;
                const count = sessionTimes[iso]?.length ?? 0;
                const hasBookedOnDate = (sessionTimes[iso] ?? []).some(
                  (time) => getBookedCount(iso, time) > 0,
                );
                const isSelected = selectedDates.includes(iso);
                const isPastLocked =
                  iso < todayIso &&
                  (sessionTimes[iso] ?? []).some((time) => isLocked(iso, time));
                const isPast = iso < todayIso && (count === 0 || isPastLocked);

                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={isPast}
                    onClick={() => toggleDateSelection(iso)}
                    aria-label={
                      isPastLocked
                        ? t('sb.dayLocked', {
                            date: formatDateShort(iso, language),
                          })
                        : formatDateShort(iso, language)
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
                  ? t('sb.tapDates')
                  : t('sb.datesSelected', { count: selectedDates.length })}
              </span>
              {selectedDates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDates([])}
                  className="font-bold text-foreground underline-offset-2 hover:underline"
                >
                  {t('sb.clear')}
                </button>
              )}
            </div>
          </div>

          <RoundTimePicker
            title={t('sb.roundStarts')}
            selectedTimes={batchTimes}
            onToggleTime={toggleBatchTime}
            onAddCustomTime={toggleBatchTime}
            badgeText={
              batchTimes.length > 0
                ? t('sb.selectedCount', { count: batchTimes.length })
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
                ? t('sb.selectToApply')
                : `${t('sb.applyRounds', { count: batchTimes.length })} ${t('sb.toDates', { count: selectedDates.length })}`}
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
                <span>{t('sb.activeWeekdays')}</span>
              </span>
              {(normalizedConfig.daysOfWeek?.length ?? 0) > 0 && (
                <span className="rounded-full bg-brand/25 px-2 py-0.5 text-[10px] font-extrabold text-brand-foreground">
                  {t('sb.daysPerWeek', {
                    count: normalizedConfig.daysOfWeek?.length ?? 0,
                  })}
                </span>
              )}
            </div>

            <div className="mt-2.5 grid grid-cols-7 gap-1">
              {WEEKDAY_ORDER.map((day) => {
                const active = (normalizedConfig.daysOfWeek ?? []).includes(
                  day,
                );
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleWeeklyDay(day)}
                    aria-pressed={active}
                    className={`rounded-xl border py-2 text-[11px] font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    {formatWeekday(day, language)}
                  </button>
                );
              })}
            </div>
          </div>

          <RoundTimePicker
            title={t('sb.dailyTimes')}
            selectedTimes={normalizedConfig.times ?? []}
            onToggleTime={toggleWeeklyTime}
            onAddCustomTime={toggleWeeklyTime}
            badgeText={
              (normalizedConfig.times?.length ?? 0) > 0
                ? t('sb.perDay', { count: normalizedConfig.times?.length ?? 0 })
                : undefined
            }
          />

          <div className="rounded-3xl border border-border bg-card p-3.5">
            <span className="block text-[13px] font-bold text-foreground">
              {t('sb.bookingWindow')}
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
                    {t(`sb.window.${opt.value}`)}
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
                    {t('sb.startDate')}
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
                    {t('sb.endDate')}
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
              {t('sb.monthlyPattern')}
            </span>

            <div className="grid grid-cols-2 gap-2">
              {MONTHLY_KINDS.map((kind) => {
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
                    {t(kind.label)}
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
                    {t('sb.dayOfMonth')}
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
                    {t('sb.shortMonths', {
                      day: normalizedConfig.dayOfMonth ?? 1,
                    })}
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
                        {t(`sb.nth.${opt.value === -1 ? 'last' : opt.value}`)}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAY_ORDER.map((day) => {
                    const active = normalizedConfig.weekday === day;
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => applyMonthlyConfig({ weekday: day })}
                        aria-pressed={active}
                        className={`rounded-xl border py-2 text-[11px] font-bold transition active:scale-95 ${
                          active
                            ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                            : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                        }`}
                      >
                        {formatWeekday(day, language)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <RoundTimePicker
            title={t('sb.monthlyTimes')}
            selectedTimes={normalizedConfig.times ?? []}
            onToggleTime={toggleMonthlyTime}
            onAddCustomTime={toggleMonthlyTime}
            badgeText={
              (normalizedConfig.times?.length ?? 0) > 0
                ? t('sb.perDay', { count: normalizedConfig.times?.length ?? 0 })
                : undefined
            }
          />

          <div className="rounded-3xl border border-border bg-card p-3.5">
            <span className="block text-[13px] font-bold text-foreground">
              {t('sb.bookingWindow')}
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
                    {t('sb.months', { count: opt.value })}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {actionError && (
        <p role="alert" className="text-[12px] font-semibold text-destructive">
          {actionError.kind === 'passed'
            ? hostErrorText(actionError.message)
            : actionError.kind === 'booked'
              ? t('sb.cannotRemove', {
                  time: actionError.time,
                  date: formatDateShort(actionError.dateIso, language),
                  count: actionError.count,
                })
              : t('sb.cannotClear', {
                  date: formatDateShort(actionError.dateIso, language),
                  times: actionError.times,
                })}
        </p>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            {t('sb.scheduled')}
          </span>
          <span className="text-[12px] font-bold text-foreground">
            {t('sb.sessions', { count: totalSessions })}{' '}
            {t('sb.acrossDays', { count: activeDateEntries.length })}
            {pastSessions > 0 &&
              ` ${t('summary.past', { count: pastSessions })}`}
          </span>
        </div>

        {bookedRoundsCount > 0 && (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-[11.5px] font-semibold text-amber-950">
            <Lock size={13} className="shrink-0 text-amber-700" />
            <span>{t('sb.bookedLocked', { count: bookedRoundsCount })}</span>
          </div>
        )}

        {pastSessions > 0 && (
          <p className="text-[11.5px] font-medium text-muted-foreground">
            {t('sb.pastLocked')}
          </p>
        )}

        {activeDateEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-secondary/40 px-4 py-3 text-center text-[12px] text-muted-foreground">
            {activeMode === 'fixed'
              ? t('sb.emptyFixed')
              : activeMode === 'weekly'
                ? t('sb.emptyWeekly')
                : t('sb.emptyMonthly')}
          </div>
        ) : (
          <div className="space-y-2">
            {visibleDateEntries.map(([dateIso, times]) => {
              const openTimes = times.filter(
                (time) => !isLocked(dateIso, time),
              );
              const allLocked = openTimes.length === 0;
              const hasAnyBooked = openTimes.some(
                (time) => getBookedCount(dateIso, time) > 0,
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
                      {formatDateShort(dateIso, language)}
                    </span>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {times.map((time) => {
                        const bookedCount = getBookedCount(dateIso, time);
                        if (isLocked(dateIso, time)) {
                          return (
                            <span
                              key={`${dateIso}-${time}`}
                              title={t('sb.pastTitle')}
                              className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-2.5 py-1 text-[11px] font-bold text-muted-foreground"
                            >
                              <Lock size={9} aria-hidden="true" />
                              <span>{time}</span>
                              <span className="sr-only">{t('sb.pastSr')}</span>
                            </span>
                          );
                        }
                        return (
                          <span
                            key={`${dateIso}-${time}`}
                            className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground"
                          >
                            <span>{time}</span>
                            {bookedCount > 0 ? (
                              <span
                                title={t('sb.booked', { count: bookedCount })}
                                className="inline-flex items-center gap-0.5 rounded-full bg-brand/30 px-1.5 py-0.5 text-[10px] font-extrabold text-brand-foreground"
                              >
                                <Lock size={9} />
                                {bookedCount}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRemoveRound(dateIso, time)}
                                aria-label={t('sb.removeRound', {
                                  time,
                                  date: formatDateShort(dateIso, language),
                                })}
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
                      aria-label={t('sb.clearDate', {
                        date: formatDateShort(dateIso, language),
                      })}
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
                    <span>{t('sb.fewer')}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown size={14} />
                    <span>
                      {t('sb.showAll', {
                        days: activeDateEntries.length,
                        sessions: totalSessions,
                      })}
                    </span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          data-field-error
          className="text-[12px] font-semibold text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}
