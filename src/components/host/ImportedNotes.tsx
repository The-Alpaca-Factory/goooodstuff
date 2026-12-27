import { useEffect, useRef, type Ref } from 'react';
import { CalendarDays, Check, ChevronRight } from 'lucide-react';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { useLanguage } from '../../i18n/useLanguage';
import { formatDayMonth, formatMonthName } from '../../../shared/utils/format';

interface ImportedProps {
  rows: { date: string; time: string }[];
}

const SHOWN = 4;

export function ImportedNote({
  rows,
  linkRef,
  onChooseAnother,
}: ImportedProps & {
  linkRef: Ref<HTMLButtonElement>;
  onChooseAnother?: () => void;
}) {
  const { t } = useHostListingTranslation();
  const ref = useRef<HTMLDivElement>(null);
  // The row that had the focus is gone, and this is what took its place
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-labelledby="schedule-import-filled"
      className="flex gap-3 rounded-2xl border border-border bg-card px-4 py-3"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
        <Check size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p
          id="schedule-import-filled"
          className="text-[14px] font-bold text-foreground"
        >
          {t('scheduleImport.filled', { count: rows.length })}
        </p>
        <p className="text-[12px] leading-snug text-muted-foreground">
          {t('scheduleImport.filledHint')}
        </p>
        {onChooseAnother && (
          <button
            ref={linkRef}
            type="button"
            aria-haspopup="dialog"
            onClick={onChooseAnother}
            className="-mb-2 flex min-h-11 items-center text-left text-[13px] font-semibold text-foreground underline underline-offset-2"
          >
            {t('scheduleImport.chooseAnother')}
          </button>
        )}
      </div>
    </div>
  );
}

export function ImportedDates({
  rows,
  onOpen,
}: ImportedProps & { onOpen: () => void }) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();
  const month = rows[0].date.slice(0, 7);
  const oneMonth = rows.every((row) => row.date.startsWith(month));
  const oneTime = rows.every((row) => row.time === rows[0].time);
  const listed = rows
    .slice(0, SHOWN)
    .map((row) => {
      const day = formatDayMonth(row.date, language);
      return oneTime ? day : `${day} · ${row.time}`;
    })
    .join(', ');
  const more =
    rows.length > SHOWN
      ? ` ${t('scheduleImport.more', { count: rows.length - SHOWN })}`
      : '';
  return (
    <div>
      <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
        {t('scheduleImport.schedule')}
      </span>
      <button
        type="button"
        onClick={onOpen}
        className="mt-1.5 flex w-full items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-left transition hover:bg-secondary/50 active:scale-[0.99]"
      >
        <CalendarDays
          size={20}
          aria-hidden="true"
          className="shrink-0 text-foreground"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold text-foreground">
            {oneMonth
              ? t('scheduleImport.datesInMonth', {
                  count: rows.length,
                  month: formatMonthName(Number(month.slice(5)) - 1, language),
                })
              : t('scheduleImport.dateCount', { count: rows.length })}
          </span>
          <span className="block text-[12px] text-muted-foreground">
            {listed}
            {more}
            {oneTime && ` · ${rows[0].time}`}
          </span>
        </span>
        <ChevronRight
          size={18}
          aria-hidden="true"
          className="shrink-0 text-muted-foreground"
        />
      </button>
    </div>
  );
}
