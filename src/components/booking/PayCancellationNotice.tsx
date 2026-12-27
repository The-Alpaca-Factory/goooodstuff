import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type { CancellationPolicy } from '../../../shared/types';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

export function PayCancellationNotice({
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
  const title =
    policy === 'reschedule_48h'
      ? t('policy.rescheduleTitle')
      : policy === 'non_refundable'
        ? t('policy.nonRefundableTitle')
        : t('policy.freeTitle');
  const copy =
    policy === 'reschedule_48h'
      ? t('policy.rescheduleBody')
      : policy === 'non_refundable'
        ? t('policy.nonRefundableBody')
        : t('policy.freeBodyPay');

  return (
    <section
      aria-label={t('policy.label')}
      className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-[12px] ${
        isStrict
          ? 'border-amber-500/25 bg-amber-500/8 text-amber-950'
          : 'border-border bg-secondary/60 text-foreground'
      }`}
    >
      {isStrict ? (
        <ShieldAlert
          size={16}
          className="mt-0.5 shrink-0 text-amber-700"
          aria-hidden="true"
        />
      ) : (
        <ShieldCheck
          size={16}
          className="mt-0.5 shrink-0 text-success-foreground"
          aria-hidden="true"
        />
      )}
      <div className="min-w-0">
        <p className="font-bold">{title}</p>
        <p className="mt-0.5 leading-snug text-muted-foreground">{copy}</p>
      </div>
    </section>
  );
}
