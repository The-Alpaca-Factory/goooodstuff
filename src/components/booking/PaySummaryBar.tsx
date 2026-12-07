import { formatDateShort, formatPrice } from '../../data/listings';

interface PaySummaryBarProps {
  title: string;
  date: string;
  time: string;
  totalGuests: number;
  totalPrice: number;
}

export function PaySummaryBar({
  title,
  date,
  time,
  totalGuests,
  totalPrice,
}: PaySummaryBarProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-secondary px-4 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-[14px] font-bold text-foreground">
          {title}
        </p>
        <p className="mt-0.5 text-[12px] font-medium text-muted-foreground">
          {formatDateShort(date)} · {time} · {totalGuests}{' '}
          {totalGuests === 1 ? 'person' : 'people'}
        </p>
      </div>
      <span className="shrink-0 text-[15px] font-bold tabular-nums text-foreground">
        {formatPrice(totalPrice)}
      </span>
    </div>
  );
}
