import { useState } from 'react';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import { maxScheduleEnd, type ScheduleRange } from '../../utils/scheduleText';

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
  const [editing, setEditing] = useState<keyof ScheduleRange | null>(null);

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
            max={name === 'to' ? maxScheduleEnd(range.from) : undefined}
            // A half-typed date stays as typed; the limits apply to it on blur
            value={
              editing === name ? (picked[name] ?? range[name]) : range[name]
            }
            onFocus={() => setEditing(name)}
            onChange={(e) => onPick({ ...picked, [name]: e.target.value })}
            onBlur={() => {
              setEditing(null);
              onPick(range);
            }}
            className="w-full min-w-0 bg-transparent text-[13px] font-bold text-foreground outline-none"
          />
        </label>
      ))}
    </div>
  );
}
