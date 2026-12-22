import { AlertCircle } from 'lucide-react';
import { formatPrice } from '../../utils/format';

export function PayPriceNotice({ from, to }: { from: number; to: number }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-3 text-[12px] font-bold text-amber-950"
    >
      <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      The price changed from {formatPrice(from)} to {formatPrice(to)}.
    </p>
  );
}
