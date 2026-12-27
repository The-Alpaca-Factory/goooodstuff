import { useLanguage } from '../../i18n/useLanguage';
import type { SelectedBookingOption } from '../../../shared/types';
import {
  formatDateShort,
  formatPartySummary,
  formatPrice,
} from '../../../shared/utils/format';

interface PaySummaryBarProps {
  title: string;
  date: string;
  time: string;
  adults: number;
  youths: number;
  selectedOptions?: SelectedBookingOption[];
  totalPrice: number;
}

export function PaySummaryBar({
  title,
  date,
  time,
  adults,
  youths,
  selectedOptions,
  totalPrice,
}: PaySummaryBarProps) {
  const language = useLanguage();
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-[14px] font-bold text-foreground">
          {title}
        </p>
        <p className="mt-0.5 text-[12px] font-medium text-muted-foreground">
          {formatDateShort(date, language)} · {time} ·{' '}
          {formatPartySummary({ adults, youths, selectedOptions }, language)}
        </p>
      </div>
      <span className="shrink-0 text-[15px] font-bold tabular-nums text-foreground">
        {formatPrice(totalPrice, language)}
      </span>
    </div>
  );
}
