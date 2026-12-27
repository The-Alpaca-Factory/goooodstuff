import { useMemo } from 'react';
import { DISCOVER_DATES } from '../../../shared/data/listings';
import { useDiscoverTranslation } from '../../i18n/useDiscoverTranslation';
import { useLanguage } from '../../i18n/useLanguage';
import type { Listing } from '../../../shared/types';
import {
  formatDayMonth,
  formatWeekday,
  parseIsoDate,
} from '../../../shared/utils/format';

interface DateStripProps {
  listings: Listing[];
  selectedDate: string | null;
  onSelectDate: (iso: string | null) => void;
  onDone: () => void;
}

export function DateStrip({
  listings,
  selectedDate,
  onSelectDate,
  onDone,
}: DateStripProps) {
  const language = useLanguage();
  const { t } = useDiscoverTranslation();
  const dateItems = useMemo(() => {
    const isos = new Set(DISCOVER_DATES);
    for (const listing of listings) {
      for (const dateIso of Object.keys(listing.slots)) {
        if ((listing.slots[dateIso]?.length ?? 0) > 0) isos.add(dateIso);
      }
    }
    return Array.from(isos).sort().slice(0, 14);
  }, [listings]);

  return (
    <div
      className="mx-4 mb-3 rounded-2xl border border-border bg-background p-3 shadow-sm"
      role="region"
      aria-label={t('dates.picker')}
    >
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        {dateItems.map((iso) => {
          const date = parseIsoDate(iso);
          const isSelected = selectedDate === iso;
          const count = listings.filter(
            (a) => (a.slots[iso]?.length ?? 0) > 0,
          ).length;

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(isSelected ? null : iso)}
              aria-pressed={isSelected}
              aria-label={t('dates.dayLabel', {
                date: formatDayMonth(iso, language),
                count,
              })}
              className={`flex min-w-[54px] flex-1 flex-col items-center justify-center rounded-xl border px-2 py-2 transition active:scale-95 ${
                isSelected
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              <span
                className={`text-[10.5px] font-semibold uppercase tracking-wide ${
                  isSelected ? 'text-white/75' : 'text-muted-foreground'
                }`}
              >
                {date ? formatWeekday(date.getDay(), language) : ''}
              </span>
              <span className="mt-0.5 text-[15px] font-bold leading-none">
                {date ? date.getDate() : iso}
              </span>
              <span
                className={`mt-1.5 h-1 w-1 rounded-full ${
                  count > 0
                    ? isSelected
                      ? 'bg-[var(--brand)]'
                      : 'bg-success'
                    : 'bg-transparent'
                }`}
              />
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-border/70 pt-2.5">
        {selectedDate ? (
          <button
            type="button"
            onClick={() => onSelectDate(null)}
            className="text-xs font-semibold text-foreground underline decoration-border underline-offset-4 transition hover:decoration-foreground"
          >
            {t('dates.clear')}
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">
            {t('dates.anyDateHint')}
          </span>
        )}

        <button
          type="button"
          onClick={onDone}
          className="rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
        >
          {t('dates.done')}
        </button>
      </div>
    </div>
  );
}
