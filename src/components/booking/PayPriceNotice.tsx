import { useLanguage } from '../../i18n/useLanguage';
import { AlertCircle } from 'lucide-react';
import { formatPrice } from '../../../shared/utils/format';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

export function PayPriceNotice({ from, to }: { from: number; to: number }) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-3 text-[12px] font-bold text-amber-950"
    >
      <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        {t('pay.priceChanged', {
          from: formatPrice(from, language),
          to: formatPrice(to, language),
        })}
      </span>
    </p>
  );
}
