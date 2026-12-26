import { useState } from 'react';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import {
  isDate,
  maxScheduleEnd,
  maxScheduleStart,
  type ScheduleRange,
} from '../../utils/scheduleText';

interface ScheduleRangeFieldsProps {
  today: string;
  range: ScheduleRange;
  picked: Partial<ScheduleRange>;
  onPick: (picked: Partial<ScheduleRange>) => void;
}

export function ScheduleRangeFields({
  today,
  range,
  picked,
  onPick,
}: ScheduleRangeFieldsProps) {
  const { t } = useHostDashboardTranslation();
  // What the focused field shows: it can be empty or half typed, and `picked` keeps only dates
  const [draft, setDraft] = useState<{
    name: keyof ScheduleRange;
    value: string;
  } | null>(null);

  return (
    <div className="grid grid-cols-2 gap-2">
      {(['from', 'to'] as const).map((name) => (
        <label
          key={name}
          className="block min-w-0 rounded-2xl border border-border bg-card px-3 py-2 focus-within:border-ink"
        >
          <span className="block text-[11px] font-semibold text-muted-foreground">
            {t(`scheduleShare.${name}`)}
          </span>
          <input
            type="date"
            min={name === 'from' ? today : range.from}
            max={
              name === 'to'
                ? maxScheduleEnd(range.from)
                : maxScheduleStart(today)
            }
            // The limits apply to the field on blur
            value={draft?.name === name ? draft.value : range[name]}
            onFocus={() => setDraft({ name, value: range[name] })}
            onChange={(e) => {
              const { value } = e.target;
              setDraft({ name, value });
              if (isDate(value)) onPick({ ...picked, [name]: value });
            }}
            onBlur={() => {
              setDraft(null);
              onPick(range);
            }}
            className="w-full min-w-0 bg-transparent text-[13px] font-bold text-foreground outline-none"
          />
        </label>
      ))}
    </div>
  );
}
