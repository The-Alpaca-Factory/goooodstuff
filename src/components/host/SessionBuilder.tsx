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
  X,
} from 'lucide-react';
import {
  DISCOVER_DATES,
  formatDateShort,
  getBangkokDateIso,
} from '../../data/listings';

const PRESET_TIMES = ['09:00', '10:00', '14:00', '16:00', '17:30', '19:30'];
const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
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

function parseYearMonth(iso: string): { year: number; month: number } {
  const parts = iso.split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    return { year: parts[0], month: parts[1] - 1 };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

interface SessionBuilderProps {
  sessionTimes: Record<string, string[]>;
  onChange: (sessionTimes: Record<string, string[]>) => void;
  /** Optional map of `${dateIso}|${time}` -> booked seat count to protect booked sessions */
  bookedCountsBySessionTime?: Record<string, number>;
  error?: string;
}

export function SessionBuilder({
  sessionTimes,
  onChange,
  bookedCountsBySessionTime = {},
  error,
}: SessionBuilderProps) {
  const todayIso = useMemo(() => getBangkokDateIso(), []);

  const initialActiveDate = useMemo(() => {
    const keys = Object.keys(sessionTimes)
      .filter((d) => (sessionTimes[d]?.length ?? 0) > 0)
      .sort();
    return keys[0] ?? DISCOVER_DATES[0]?.iso ?? todayIso;
  }, [sessionTimes, todayIso]);

  const [selectedDate, setSelectedDate] = useState<string>(initialActiveDate);
  const [calendarMonth, setCalendarMonth] = useState<{
    year: number;
    month: number;
  }>(() => parseYearMonth(initialActiveDate));
  const [showFullCalendar, setShowFullCalendar] = useState(false);
  const [customTime, setCustomTime] = useState('11:00');
  const [timeError, setTimeError] = useState<string | null>(null);

  const calendarCells = useMemo(() => {
    const { year, month } = calendarMonth;
    const firstDayOffset = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; iso?: string }> = [];
    for (let i = 0; i < firstDayOffset; i++) {
      cells.push({ day: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, iso: toIsoDate(year, month, day) });
    }
    return cells;
  }, [calendarMonth]);

  const discoverIsoSet = useMemo(
    () => new Set(DISCOVER_DATES.map((d) => d.iso)),
    [],
  );

  const activeDateEntries = useMemo(() => {
    return Object.entries(sessionTimes)
      .filter(([, times]) => Array.isArray(times) && times.length > 0)
      .sort(([a], [b]) => a.localeCompare(b));
  }, [sessionTimes]);

  const totalSessions = useMemo(
    () => activeDateEntries.reduce((sum, [, times]) => sum + times.length, 0),
    [activeDateEntries],
  );

  const selectedDateTimes = sessionTimes[selectedDate] ?? [];

  const getBookedCount = (dateIso: string, time: string): number =>
    bookedCountsBySessionTime[`${dateIso}|${time}`] ?? 0;

  const toggleTimeForDate = (dateIso: string, time: string) => {
    setTimeError(null);
    const existing = sessionTimes[dateIso] ?? [];
    const hasTime = existing.includes(time);

    if (hasTime) {
      const bookedCount = getBookedCount(dateIso, time);
      if (bookedCount > 0) {
        setTimeError(
          `Cannot remove ${time} on ${formatDateShort(dateIso)} — ${bookedCount} ${
            bookedCount === 1 ? 'seat is' : 'seats are'
          } already booked.`,
        );
        return;
      }
    }

    const nextTimes = hasTime
      ? existing.filter((t) => t !== time)
      : [...existing, time].sort();

    const nextSessionTimes = { ...sessionTimes };
    if (nextTimes.length === 0) {
      delete nextSessionTimes[dateIso];
    } else {
      nextSessionTimes[dateIso] = nextTimes;
    }
    onChange(nextSessionTimes);
  };

  const handleAddCustomTime = () => {
    setTimeError(null);
    const trimmed = customTime.trim();
    if (!/^\d{2}:\d{2}$/.test(trimmed)) {
      setTimeError('Use HH:MM format (e.g. 11:30)');
      return;
    }
    const [hh, mm] = trimmed.split(':').map(Number);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
      setTimeError('Enter a valid 24-hour time');
      return;
    }

    const existing = sessionTimes[selectedDate] ?? [];
    if (existing.includes(trimmed)) {
      setTimeError(
        `${trimmed} is already added for ${formatDateShort(selectedDate)}`,
      );
      return;
    }

    onChange({
      ...sessionTimes,
      [selectedDate]: [...existing, trimmed].sort(),
    });
  };

  const handleRemoveDate = (dateIso: string) => {
    setTimeError(null);
    const times = sessionTimes[dateIso] ?? [];
    const bookedTimes = times.filter((t) => getBookedCount(dateIso, t) > 0);
    if (bookedTimes.length > 0) {
      setTimeError(
        `Cannot clear ${formatDateShort(dateIso)} — ${bookedTimes.join(', ')} already has booked guests.`,
      );
      return;
    }
    const nextSessionTimes = { ...sessionTimes };
    delete nextSessionTimes[dateIso];
    onChange(nextSessionTimes);
  };

  const shiftMonth = (delta: number) => {
    setCalendarMonth((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const handleSelectDate = (iso: string) => {
    setSelectedDate(iso);
    setCalendarMonth(parseYearMonth(iso));
    setTimeError(null);
  };

  const activeMonthLabel = `${MONTHS_LONG[calendarMonth.month]} ${calendarMonth.year}`;

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
              {activeMonthLabel}
            </span>
            <span className="rounded-full bg-brand/20 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-brand-foreground">
              Upcoming
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowFullCalendar((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground transition hover:bg-border/70"
          >
            <Calendar size={12} />
            <span>{showFullCalendar ? 'Hide calendar' : 'Full calendar'}</span>
            {showFullCalendar ? (
              <ChevronUp size={12} />
            ) : (
              <ChevronDown size={12} />
            )}
          </button>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {DISCOVER_DATES.map((item) => {
            const isSelected = selectedDate === item.iso;
            const sessionTimeCount = sessionTimes[item.iso]?.length ?? 0;

            return (
              <button
                key={item.iso}
                type="button"
                onClick={() => handleSelectDate(item.iso)}
                aria-pressed={isSelected}
                className={`relative flex min-w-[58px] shrink-0 flex-col items-center rounded-2xl border px-2.5 py-2.5 transition active:scale-95 ${
                  isSelected
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : sessionTimeCount > 0
                      ? 'border-[var(--ink)]/35 bg-white text-foreground hover:border-[var(--ink)]/60'
                      : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider ${
                    isSelected ? 'text-white/75' : 'text-muted-foreground'
                  }`}
                >
                  {item.dayShort}
                </span>
                <span className="mt-0.5 text-[16px] font-extrabold leading-none">
                  {item.dayNum}
                </span>
                <span
                  className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
                    sessionTimeCount > 0
                      ? isSelected
                        ? 'bg-[var(--brand)]'
                        : 'bg-available'
                      : 'bg-transparent'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {showFullCalendar && (
          <div className="mt-3 rounded-3xl border border-border bg-card p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-white text-foreground transition hover:bg-secondary active:scale-95"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="text-[13px] font-bold text-foreground">
                {activeMonthLabel}
              </span>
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
              {WEEKDAYS.map((wd) => (
                <span
                  key={wd}
                  className="text-[10px] font-semibold tracking-wider text-muted-foreground"
                >
                  {wd}
                </span>
              ))}
            </div>

            <div className="mt-2 grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (cell.day === null || !cell.iso) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }

                const iso = cell.iso;
                const count = sessionTimes[iso]?.length ?? 0;
                const isSelected = selectedDate === iso;
                const isDiscoverDay = discoverIsoSet.has(iso);
                const isPast = iso < todayIso && count === 0;

                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={isPast}
                    onClick={() => setSelectedDate(iso)}
                    aria-pressed={isSelected}
                    className={`flex h-9 flex-col items-center justify-center rounded-xl border text-[12px] font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ${
                      isSelected
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                        : count > 0
                          ? 'border-[var(--ink)]/35 bg-white text-foreground hover:border-[var(--ink)]/60'
                          : isDiscoverDay
                            ? 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                            : 'border-transparent bg-transparent text-foreground/80 hover:border-[var(--ink)]/30 hover:bg-white'
                    }`}
                  >
                    <span className="leading-none">{cell.day}</span>
                    {count > 0 && (
                      <span
                        className={`mt-0.5 h-1 w-1 rounded-full ${
                          isSelected ? 'bg-[var(--brand)]' : 'bg-available'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-border bg-secondary/45 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-foreground">
            <Clock size={14} className="text-muted-foreground" />
            <span>Times for {formatDateShort(selectedDate)}</span>
          </div>
          {selectedDateTimes.length > 0 && (
            <span className="rounded-full bg-brand/25 px-2 py-0.5 text-[10px] font-extrabold text-brand-foreground">
              {selectedDateTimes.length} active
            </span>
          )}
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {PRESET_TIMES.map((time) => {
            const active = selectedDateTimes.includes(time);
            const bookedCount = getBookedCount(selectedDate, time);
            return (
              <button
                key={time}
                type="button"
                onClick={() => toggleTimeForDate(selectedDate, time)}
                aria-pressed={active}
                className={`inline-flex items-center justify-center gap-1 rounded-2xl border py-2.5 text-[13px] font-bold transition active:scale-95 ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                <span>{time}</span>
                {bookedCount > 0 && (
                  <Lock
                    size={11}
                    className="text-[var(--brand)]"
                    aria-label="Has booked guests"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <input
            type="time"
            value={customTime}
            onChange={(e) => {
              setCustomTime(e.target.value);
              setTimeError(null);
            }}
            aria-label="Custom start time"
            className="flex-1 rounded-2xl border border-border bg-white px-3.5 py-2 text-[13px] font-semibold text-foreground focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
          />
          <button
            type="button"
            onClick={handleAddCustomTime}
            className="inline-flex items-center gap-1 rounded-2xl border border-ink bg-card px-3.5 py-2 text-[12px] font-bold text-foreground transition hover:bg-ink hover:text-ink-foreground active:scale-95"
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

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Scheduled sessions
          </span>
          <span className="text-[12px] font-bold text-foreground">
            {totalSessions} {totalSessions === 1 ? 'session' : 'sessions'}{' '}
            across {activeDateEntries.length}{' '}
            {activeDateEntries.length === 1 ? 'day' : 'days'}
          </span>
        </div>

        {activeDateEntries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-secondary/40 px-4 py-3 text-center text-[12px] text-muted-foreground">
            Pick a date above and tap at least one start time.
          </div>
        ) : (
          <div className="space-y-2">
            {activeDateEntries.map(([dateIso, times]) => {
              const hasAnyBooked = times.some(
                (t) => getBookedCount(dateIso, t) > 0,
              );
              return (
                <div
                  key={dateIso}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleSelectDate(dateIso)}
                      className="text-left text-[13px] font-bold text-foreground hover:underline"
                    >
                      {formatDateShort(dateIso)}
                    </button>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {times.map((t) => {
                        const bookedCount = getBookedCount(dateIso, t);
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
                                onClick={() => toggleTimeForDate(dateIso, t)}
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

                  {!hasAnyBooked && (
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
          </div>
        )}
      </div>

      {error && (
        <p className="text-[12px] font-semibold text-destructive">{error}</p>
      )}
    </div>
  );
}
