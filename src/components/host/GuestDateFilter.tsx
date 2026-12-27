import { useLanguage } from '../../i18n/useLanguage';
import { Clock, Loader2, Lock, LockOpen } from 'lucide-react';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import { formatDateShort } from '../../../shared/utils/format';
import type { Session } from '../../../shared/types';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';

interface GuestDateFilterProps {
  selectedDate: string;
  sessionDates: string[];
  bookingCountByDate: Record<string, number>;
  totalCount: number;
  sessionsForSelectedDate: Session[];
  hasSessions: boolean;
  busySessionIds: ReadonlySet<string>;
  onSelectDate: (date: string) => void;
  onToggleSessionFull: (session: Session) => void;
}

export function GuestDateFilter({
  selectedDate,
  sessionDates,
  bookingCountByDate,
  totalCount,
  sessionsForSelectedDate,
  hasSessions,
  busySessionIds,
  onSelectDate,
  onToggleSessionFull,
}: GuestDateFilterProps) {
  const language = useLanguage();
  const { t } = useHostGuestsTranslation();
  const offline = !useOnline();

  return (
    <section aria-label={t('dates.label')}>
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
          <span>{t('dates.all')}</span>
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
              <span>{formatDateShort(dateIso, language)}</span>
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

      {selectedDate === 'all' && hasSessions && (
        <p className="mt-2 text-[11px] font-medium text-muted-foreground">
          {t('dates.pickDate')}
        </p>
      )}

      {selectedDate !== 'all' && sessionsForSelectedDate.length > 0 && (
        <div className="mt-2.5 space-y-2">
          {sessionsForSelectedDate.map((sess) => {
            const isCancelledSession = sess.status === 'cancelled';
            const marked = Boolean(sess.hostMarkedFull);
            const busy = busySessionIds.has(sess.id);
            const ToggleIcon = busy ? Loader2 : marked ? LockOpen : Lock;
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
                      {formatDateShort(sess.dateIso, language)} ·{' '}
                      {sess.startTime}
                    </span>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      {t('dates.seats', {
                        booked: sess.bookedSeats,
                        capacity: sess.capacity,
                      })}
                    </span>
                  </div>
                  {sess.status === 'full' && (
                    <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">
                      {marked ? t('dates.fullByYou') : t('dates.soldOut')}
                    </p>
                  )}
                  {isCancelledSession && (
                    <p className="mt-0.5 text-[11px] font-medium text-destructive/90">
                      {t('dates.cancelled')}
                      {sess.cancelReason ? ` · ${sess.cancelReason}` : ''}
                    </p>
                  )}
                </div>

                {!isCancelledSession ? (
                  <button
                    type="button"
                    // A second tap of a double tap would undo the first one once the server has answered
                    onClick={(e) => e.detail <= 1 && onToggleSessionFull(sess)}
                    disabled={busy || offline}
                    aria-busy={busy}
                    className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition active:scale-95 disabled:opacity-50 ${
                      marked
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                    }`}
                  >
                    <ToggleIcon
                      size={12}
                      className={busy ? 'animate-spin' : undefined}
                      aria-hidden="true"
                    />
                    {marked ? t('dates.reopen') : t('dates.markFull')}
                  </button>
                ) : (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide text-destructive">
                    {t('dates.cancelledBadge')}
                  </span>
                )}
              </div>
            );
          })}
          {offline && <OfflineReason action="change a Session" />}
        </div>
      )}
    </section>
  );
}
