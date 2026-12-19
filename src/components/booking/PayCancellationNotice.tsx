import { ShieldAlert, ShieldCheck } from 'lucide-react';
import type { CancellationPolicy } from '../../types';

export function PayCancellationNotice({
  isNonRefundable,
  cancellationPolicyCode,
}: {
  isNonRefundable: boolean;
  cancellationPolicyCode?: CancellationPolicy;
}) {
  const policy: CancellationPolicy =
    cancellationPolicyCode ?? (isNonRefundable ? 'non_refundable' : 'free_24h');
  const isStrict = policy !== 'free_24h';
  const title =
    policy === 'reschedule_48h'
      ? 'No refund · Reschedule ≥48h'
      : policy === 'non_refundable'
        ? 'Non-refundable'
        : 'Free cancellation up to 24 hrs before start';
  const copy =
    policy === 'reschedule_48h'
      ? 'No refund · Message your host at least 48 hours before the session to reschedule.'
      : policy === 'non_refundable'
        ? 'Non-refundable · contact your host directly via social media / Host Contact to arrange any cancellation or reschedule.'
        : 'Cancel at least 24 hours before start time for a full refund arranged directly by the Host.';

  return (
    <section
      aria-label="Cancellation policy"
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
