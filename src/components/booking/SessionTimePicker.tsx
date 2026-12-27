import { useLanguage } from '../../i18n/useLanguage';
import { formatDateShort } from '../../../shared/utils/format';
import type { Session } from '../../../shared/types';
import { isSessionOpen } from '../../utils/bookingSessionSelection';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface SessionTimePickerProps {
  selectedDate: string;
  hasLiveSessions: boolean;
  sessionsForDate: Session[];
  selectedSession: Session | null;
  onSelectSession: (session: Session) => void;
  sessionStartTimes: string[];
  selectedTime: string;
  onSelectTime: (time: string) => void;
}

export function SessionTimePicker({
  selectedDate,
  hasLiveSessions,
  sessionsForDate,
  selectedSession,
  onSelectSession,
  sessionStartTimes,
  selectedTime,
  onSelectTime,
}: SessionTimePickerProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  return (
    <section aria-label={t('date.availableTimes')}>
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-bold text-foreground">
          {t('date.availableTimes')}
        </h2>
        {selectedDate && (
          <span className="text-xs font-medium text-muted-foreground">
            {formatDateShort(selectedDate, language)} · ICT
          </span>
        )}
      </div>

      {hasLiveSessions ? (
        sessionsForDate.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-border bg-card px-4 py-3 text-[13px] text-muted-foreground">
            {t('date.noSessions')}
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2.5">
            {sessionsForDate.map((session) => {
              const open = isSessionOpen(session);
              const active = open && selectedSession?.id === session.id;
              const seatsText = !open
                ? t('common.soldOut')
                : t('common.seatsLeft', { count: session.remainingSeats });

              return (
                <button
                  key={session.id}
                  type="button"
                  disabled={!open}
                  onClick={() => onSelectSession(session)}
                  aria-pressed={active}
                  className={`flex flex-col items-start rounded-2xl border px-4 py-2.5 text-left transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-55 ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                      : open
                        ? 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                        : 'border-border/70 bg-secondary/70 text-muted-foreground'
                  }`}
                >
                  <span className="text-[14px] font-bold leading-tight">
                    {session.startTime}
                  </span>
                  <span
                    className={`mt-0.5 text-[11px] font-semibold ${
                      active
                        ? 'text-[var(--brand)]'
                        : !open
                          ? 'text-destructive'
                          : session.remainingSeats <= 2
                            ? 'text-amber-700'
                            : 'text-muted-foreground'
                    }`}
                  >
                    {seatsText}
                  </span>
                </button>
              );
            })}
          </div>
        )
      ) : (
        <div className="mt-3 flex flex-wrap gap-2.5">
          {sessionStartTimes.map((sessionTime) => {
            const active = sessionTime === selectedTime;
            return (
              <button
                key={sessionTime}
                type="button"
                onClick={() => onSelectTime(sessionTime)}
                aria-pressed={active}
                className={`rounded-full border px-5 py-2.5 text-[14px] font-bold transition active:scale-95 ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                {sessionTime}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
