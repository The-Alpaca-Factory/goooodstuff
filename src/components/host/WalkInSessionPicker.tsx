import { useLanguage } from '../../i18n/useLanguage';
import type { Session } from '../../../shared/types';
import { formatDateShort } from '../../../shared/utils/format';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';

export function WalkInSessionPicker({
  availableDates,
  selectedDate,
  sessionsForSelectedDate,
  selectedSessionId,
  submitting,
  onSelectDate,
  onSelectSession,
}: {
  availableDates: string[];
  selectedDate: string;
  sessionsForSelectedDate: Session[];
  selectedSessionId: string | undefined;
  submitting: boolean;
  onSelectDate: (dateIso: string) => void;
  onSelectSession: (session: Session) => void;
}) {
  const language = useLanguage();
  const { t } = useHostGuestsTranslation();
  return (
    <>
      <div>
        <p className="text-[13px] font-bold text-foreground">
          {t('walkIn.date')}
        </p>
        {availableDates.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-border bg-secondary/60 px-3.5 py-2.5 text-[12px] text-muted-foreground">
            {t('walkIn.noSessions')}
          </p>
        ) : (
          <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
            {availableDates.map((dateIso) => {
              const active = dateIso === selectedDate;
              return (
                <button
                  key={dateIso}
                  type="button"
                  disabled={submitting}
                  onClick={() => onSelectDate(dateIso)}
                  aria-pressed={active}
                  className={`shrink-0 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                      : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                  }`}
                >
                  {formatDateShort(dateIso, language)}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {availableDates.length > 0 && (
        <div>
          <p className="text-[13px] font-bold text-foreground">
            {t('walkIn.time')}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {sessionsForSelectedDate.map((session) => {
              const active = session.id === selectedSessionId;
              const full = session.remainingSeats <= 0;
              return (
                <button
                  key={session.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => onSelectSession(session)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                      : full
                        ? 'border-border/70 bg-secondary/60 text-muted-foreground'
                        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                  }`}
                >
                  <span>{session.startTime}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                      active
                        ? full
                          ? 'bg-destructive text-white'
                          : 'bg-brand text-brand-foreground'
                        : full
                          ? 'bg-destructive/15 text-destructive'
                          : 'bg-secondary text-muted-foreground'
                    }`}
                  >
                    {full
                      ? t('walkIn.full')
                      : t('walkIn.left', { count: session.remainingSeats })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
