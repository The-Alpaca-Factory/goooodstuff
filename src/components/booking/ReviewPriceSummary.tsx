import { useLanguage } from '../../i18n/useLanguage';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type {
  CancellationPolicy,
  SelectedBookingOption,
} from '../../../shared/types';
import { formatPrice } from '../../../shared/utils/format';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface ReviewPriceSummaryProps {
  safeAdults: number;
  youths: number;
  adultTotal: number;
  youthTotal: number;
  total: number;
  isFreeListing: boolean;
  selectedOptions?: SelectedBookingOption[];
}

export function ReviewPriceSummary({
  safeAdults,
  youths,
  adultTotal,
  youthTotal,
  total,
  isFreeListing,
  selectedOptions,
}: ReviewPriceSummaryProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const options = selectedOptions?.filter((o) => o.quantity > 0) ?? [];

  return (
    <section className="rounded-3xl border border-border bg-card px-4 py-4">
      <div className="space-y-2 text-[14px]">
        {options.length > 0
          ? options.map((opt) => (
              <div
                key={opt.id}
                className="flex items-center justify-between gap-2 text-muted-foreground"
              >
                <span className="min-w-0 truncate">
                  {opt.name} × {opt.quantity}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {formatPrice(opt.unitPrice * opt.quantity, language)}
                </span>
              </div>
            ))
          : youths > 0 && (
              <>
                {safeAdults > 0 && (
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>{t('review.adultLine', { count: safeAdults })}</span>
                    <span className="font-medium tabular-nums">
                      {formatPrice(adultTotal, language)}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>{t('review.youthLine', { count: youths })}</span>
                  <span className="font-medium tabular-nums">
                    {formatPrice(youthTotal, language)}
                  </span>
                </div>
              </>
            )}
        <div className="flex items-center justify-between text-muted-foreground">
          <span>{t('review.subtotal')}</span>
          <span className="font-medium tabular-nums">
            {formatPrice(total, language)}
          </span>
        </div>
      </div>

      <div className="my-3 border-t border-border" />

      <div className="flex items-center justify-between">
        <span className="text-[16px] font-bold text-foreground">
          {t('common.total')}
        </span>
        <span className="text-[19px] font-bold tabular-nums text-foreground">
          {formatPrice(total, language)}
        </span>
      </div>

      {isFreeListing && (
        <p className="mt-2 text-[12px] font-medium text-muted-foreground">
          {t('review.noPayment')}
        </p>
      )}
    </section>
  );
}

export function ReviewCancellationNotice({
  isNonRefundable,
  cancellationPolicyCode,
}: {
  isNonRefundable: boolean;
  cancellationPolicyCode?: CancellationPolicy;
}) {
  const { t } = useBookingTranslation();
  const policy: CancellationPolicy =
    cancellationPolicyCode ?? (isNonRefundable ? 'non_refundable' : 'free_24h');
  const isStrict = policy !== 'free_24h';
  const copy =
    policy === 'reschedule_48h'
      ? t('policy.rescheduleBody')
      : policy === 'non_refundable'
        ? t('policy.nonRefundableBody')
        : t('policy.freeBodyReview');

  return (
    <div
      className={`flex items-start gap-3 rounded-2xl px-4 py-3.5 ${
        isStrict ? 'border border-amber-500/25 bg-amber-500/10' : 'bg-secondary'
      }`}
    >
      {isStrict ? (
        <ShieldAlert
          size={18}
          className="mt-0.5 shrink-0 text-amber-800"
          aria-hidden="true"
        />
      ) : (
        <ShieldCheck
          size={18}
          className="mt-0.5 shrink-0 text-foreground"
          aria-hidden="true"
        />
      )}
      <div className="min-w-0">
        <p className="text-[12px] font-bold uppercase tracking-wider text-foreground/75">
          {t('policy.heading')}
        </p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-foreground/85">
          {copy}
        </p>
      </div>
    </div>
  );
}
