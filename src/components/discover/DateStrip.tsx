import { useMemo } from 'react';
import { DISCOVER_DATES, createDiscoverDateItem } from '../../data/listings';
import { useListingsSlice } from '../../store/appStore';

interface DateStripProps {
  selectedDate: string | null;
  onSelectDate: (iso: string | null) => void;
  onDone: () => void;
}

export function DateStrip({
  selectedDate,
  onSelectDate,
  onDone,
}: DateStripProps) {
  const { allListings } = useListingsSlice();

  const dateItems = useMemo(() => {
    const byIso = new Map(DISCOVER_DATES.map((item) => [item.iso, item]));
    for (const listing of allListings) {
      for (const dateIso of Object.keys(listing.slots)) {
        if ((listing.slots[dateIso]?.length ?? 0) > 0 && !byIso.has(dateIso)) {
          byIso.set(dateIso, createDiscoverDateItem(dateIso));
        }
      }
    }
    return Array.from(byIso.values())
      .sort((a, b) => a.iso.localeCompare(b.iso))
      .slice(0, 14);
  }, [allListings]);

  return (
    <div
      className="mx-4 mb-3 rounded-2xl border border-border bg-background p-3 shadow-sm"
      role="region"
      aria-label="Date picker"
    >
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        {dateItems.map((item) => {
          const isSelected = selectedDate === item.iso;
          const count = allListings.filter(
            (a) => (a.slots[item.iso]?.length ?? 0) > 0,
          ).length;

          return (
            <button
              key={item.iso}
              type="button"
              onClick={() => onSelectDate(isSelected ? null : item.iso)}
              aria-pressed={isSelected}
              aria-label={`${item.label}, ${count} listings`}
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
                {item.dayShort}
              </span>
              <span className="mt-0.5 text-[15px] font-bold leading-none">
                {item.dayNum}
              </span>
              <span
                className={`mt-1.5 h-1 w-1 rounded-full ${
                  count > 0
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

      <div className="mt-2.5 flex items-center justify-between border-t border-border/70 pt-2.5">
        {selectedDate ? (
          <button
            type="button"
            onClick={() => onSelectDate(null)}
            className="text-xs font-semibold text-foreground underline decoration-border underline-offset-4 transition hover:decoration-foreground"
          >
            Clear date
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">
            Any date · showing everything
          </span>
        )}

        <button
          type="button"
          onClick={onDone}
          className="rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
        >
          Done
        </button>
      </div>
    </div>
  );
}
