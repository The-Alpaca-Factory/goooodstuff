import { Ban, Clock } from 'lucide-react';
import { formatDateShort } from '../../data/listings';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { Session } from '../../types';

interface GuestDateFilterProps {
  selectedDate: string;
  sessionDates: string[];
  bookingCountByDate: Record<string, number>;
  totalCount: number;
  sessionsForSelectedDate: Session[];
  onSelectDate: (date: string) => void;
  onRequestCancelSession: (session: Session) => void;
}

export function GuestDateFilter({
  selectedDate,
  sessionDates,
  bookingCountByDate,
  totalCount,
  sessionsForSelectedDate,
  onSelectDate,
  onRequestCancelSession,
}: GuestDateFilterProps) {
  return (
    <section aria-label="Filter by session date">
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 py-0.5">
        <button
          type="button"
          onClick={() => onSelectDate('all')}
          aria-pressed={selectedDate === 'all'}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12px] font-bold transition active:scale-95 ${
            selectedDate === 'all'
              ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
              : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
          }`}
        >
          <span>All dates</span>
          <span
            className={`inline-flex min-w-[1.15rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
              selectedDate === 'all'
                ? 'bg-brand text-brand-foreground'
                : 'bg-secondary text-foreground'
            }`}
          >
            {totalCount}
          </span>
        </button>

        {sessionDates.map((dateIso) => {
          const active = selectedDate === dateIso;
          const count = bookingCountByDate[dateIso] ?? 0;
          return (
            <button
              key={dateIso}
              type="button"
              onClick={() => onSelectDate(dateIso)}
              aria-pressed={active}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12px] font-bold transition active:scale-95 ${
                active
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              <span>{formatDateShort(dateIso)}</span>
              <span
                className={`inline-flex min-w-[1.15rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  active
                    ? 'bg-brand text-brand-foreground'
                    : 'bg-secondary text-muted-foreground'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {isSupabaseConfigured &&
        selectedDate !== 'all' &&
        sessionsForSelectedDate.length > 0 && (
          <div className="mt-2.5 space-y-2">
            {sessionsForSelectedDate.map((sess) => {
              const isCancelledSession = sess.status === 'cancelled';
              return (
                <div
                  key={sess.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-[12px] ${
                    isCancelledSession
                      ? 'border-destructive/25 bg-destructive/5 text-destructive'
                      : 'border-border bg-card text-foreground'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 font-bold">
                      <Clock
                        size={12}
                        className="shrink-0 opacity-70"
                        aria-hidden="true"
                      />
                      <span>
                        {formatDateShort(sess.dateIso)} · {sess.startTime}
                      </span>
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        ({sess.bookedSeats}/{sess.capacity} seats)
                      </span>
                    </div>
                    {isCancelledSession && (
                      <p className="mt-0.5 text-[11px] font-medium text-destructive/90">
                        Session cancelled
                        {sess.cancelReason ? ` · ${sess.cancelReason}` : ''}
                      </p>
                    )}
                  </div>

                  {!isCancelledSession ? (
                    <button
                      type="button"
                      onClick={() => onRequestCancelSession(sess)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-[11px] font-bold text-destructive transition hover:bg-destructive/10 active:scale-95"
                    >
                      <Ban size={12} aria-hidden="true" />
                      Cancel Session
                    </button>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-destructive">
                      Cancelled
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
    </section>
  );
}
