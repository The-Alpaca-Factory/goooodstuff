import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getBangkokDateIso } from '../../../shared/data/listings';
import type { Session } from '../../../shared/types';
import { useLanguage } from '../../i18n/useLanguage';
import {
  formatLongDate,
  formatMonthTitle,
  formatWeekday,
  toIsoDate,
} from '../../../shared/utils/format';
import { WEEKDAY_ORDER } from '../../utils/scheduleGenerator';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface BookingCalendarProps {
  /** Map of ISO date (YYYY-MM-DD) -> available Session start times */
  sessionTimes: Record<string, string[]>;
  sessions?: Session[];
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
}

function parseYearMonth(iso: string): { year: number; month: number } | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month] = parts;
  if (month < 1 || month > 12) return null;
  return { year, month: month - 1 };
}

export function BookingCalendar({
  sessionTimes,
  sessions,
  selectedDate,
  onSelectDate,
}: BookingCalendarProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const dayAvailability = useMemo(() => {
    const map = new Map<
      string,
      { totalCount: number; openCount: number; remainingSeats: number }
    >();

    if (sessions && sessions.length > 0) {
      for (const session of sessions) {
        if (session.status === 'cancelled') continue;
        const current = map.get(session.dateIso) ?? {
          totalCount: 0,
          openCount: 0,
          remainingSeats: 0,
        };
        current.totalCount += 1;
        if (session.status === 'open' && session.remainingSeats > 0) {
          current.openCount += 1;
          current.remainingSeats += session.remainingSeats;
        }
        map.set(session.dateIso, current);
      }
      return map;
    }

    for (const [dateIso, daySessionTimes] of Object.entries(sessionTimes)) {
      if (!Array.isArray(daySessionTimes) || daySessionTimes.length === 0)
        continue;
      map.set(dateIso, {
        totalCount: daySessionTimes.length,
        openCount: daySessionTimes.length,
        remainingSeats: daySessionTimes.length,
      });
    }
    return map;
  }, [sessions, sessionTimes]);

  const initialMonth = useMemo(() => {
    const fromSelected = parseYearMonth(selectedDate);
    if (fromSelected) return fromSelected;

    const sortedDates = Array.from(dayAvailability.keys()).sort();
    for (const iso of sortedDates) {
      const parsed = parseYearMonth(iso);
      if (parsed) return parsed;
    }

    const todayParsed = parseYearMonth(getBangkokDateIso());
    return todayParsed ?? { year: 2026, month: 11 };
  }, [selectedDate, dayAvailability]);

  const [displayMonth, setDisplayMonth] = useState(initialMonth);

  useEffect(() => {
    const fromSelected = parseYearMonth(selectedDate);
    if (fromSelected) {
      setDisplayMonth((prev) =>
        prev.year === fromSelected.year && prev.month === fromSelected.month
          ? prev
          : fromSelected,
      );
    }
  }, [selectedDate]);

  const { year, month } = displayMonth;
  const monthLabel = formatMonthTitle(year, month, language);
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  // Monday-first offset: JS getDay() returns 0=Sun..6=Sat -> (day + 6) % 7
  const firstDayOffset = (new Date(year, month, 1).getDay() + 6) % 7;

  const cells: Array<{ day: number | null; iso?: string }> = [];
  for (let i = 0; i < firstDayOffset; i++) {
    cells.push({ day: null });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({ day, iso: toIsoDate(year, month, day) });
  }

  const goPrevMonth = () => {
    setDisplayMonth((prev) =>
      prev.month === 0
        ? { year: prev.year - 1, month: 11 }
        : { year: prev.year, month: prev.month - 1 },
    );
  };

  const goNextMonth = () => {
    setDisplayMonth((prev) =>
      prev.month === 11
        ? { year: prev.year + 1, month: 0 }
        : { year: prev.year, month: prev.month + 1 },
    );
  };

  return (
    <section aria-label={t('date.calendarLabel', { month: monthLabel })}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-foreground">{monthLabel}</h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label={t('date.previousMonth')}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label={t('date.nextMonth')}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAY_ORDER.map((weekday) => (
          <span
            key={weekday}
            className="text-[10px] font-semibold tracking-wider text-muted-foreground"
          >
            {formatWeekday(weekday, language).toUpperCase()}
          </span>
        ))}
      </div>

      <div className="mt-2 grid grid-cols-7 gap-1.5">
        {cells.map((cell, idx) => {
          if (cell.day === null || !cell.iso) {
            return <div key={`empty-${idx}`} className="h-11" />;
          }

          const iso = cell.iso;
          const info = dayAvailability.get(iso);
          const hasAnySession = Boolean(info && info.totalCount > 0);
          const hasOpenSession = Boolean(info && info.openCount > 0);
          const isSelected = selectedDate === iso;

          if (!hasAnySession) {
            return (
              <button
                key={iso}
                type="button"
                disabled
                aria-label={t('date.dayUnavailable', {
                  date: formatLongDate(year, month, cell.day, language),
                })}
                className="flex h-11 items-center justify-center rounded-2xl text-[14px] font-medium text-muted-foreground/45 line-through"
              >
                {cell.day}
              </button>
            );
          }

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              aria-pressed={isSelected}
              aria-label={
                hasOpenSession
                  ? t('date.daySessions', {
                      date: formatLongDate(year, month, cell.day, language),
                      count: info!.openCount,
                    })
                  : t('date.daySoldOut', {
                      date: formatLongDate(year, month, cell.day, language),
                    })
              }
              className={`flex h-11 flex-col items-center justify-center rounded-2xl border text-[14px] font-bold transition active:scale-95 ${
                isSelected
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : hasOpenSession
                    ? 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    : 'border-border/70 bg-secondary/70 text-muted-foreground hover:border-border'
              }`}
            >
              <span className="leading-none">{cell.day}</span>
              {!isSelected && (
                <span
                  aria-hidden="true"
                  className={`mt-1 h-1.5 w-1.5 rounded-full ${
                    hasOpenSession ? 'bg-brand' : 'bg-muted-foreground/40'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
