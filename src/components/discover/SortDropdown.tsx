import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { SortOption } from '../../types';
import { SORT_OPTIONS } from '../../utils/discoverFilters';

interface SortDropdownProps {
  value: SortOption;
  onChange: (next: SortOption) => void;
  align?: 'left' | 'right';
  onOpen?: () => void;
}

export function SortDropdown({
  value,
  onChange,
  align = 'right',
  onOpen,
}: SortDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLabel =
    SORT_OPTIONS.find((opt) => opt.value === value)?.label ?? 'Top rated';

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((prev) => !prev);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Sort activities: ${currentLabel}`}
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-3.5 py-1.5 text-[13px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-secondary/60 active:scale-[0.98]"
      >
        {value === 'for-you' && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-[var(--brand)]"
            aria-hidden="true"
          />
        )}
        <span>{currentLabel}</span>
        <ChevronDown
          size={14}
          strokeWidth={2.2}
          className={`text-slate-500 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Sort by"
          className={`absolute top-full z-30 mt-1.5 min-w-[196px] rounded-2xl border border-border bg-white p-1.5 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)] ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {SORT_OPTIONS.map((option) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] transition ${
                  selected
                    ? 'bg-secondary font-semibold text-foreground'
                    : 'font-medium text-slate-600 hover:bg-secondary/60 hover:text-foreground'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {option.value === 'for-you' && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[var(--brand)]"
                      aria-hidden="true"
                    />
                  )}
                  <span>{option.label}</span>
                </span>
                {selected && (
                  <Check
                    size={15}
                    strokeWidth={2.4}
                    className="text-available"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
