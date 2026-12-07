import { ShieldAlert, ShieldCheck } from 'lucide-react';

export function PayCancellationNotice({
  isNonRefundable,
}: {
  isNonRefundable: boolean;
}) {
  const title = isNonRefundable
    ? 'Non-refundable'
    : 'Free cancellation up to 24 hrs before start';
  const copy = isNonRefundable
    ? 'Once verified by the Host, this booking cannot be refunded.'
    : 'Cancel at least 24 hours before start time for a full refund arranged directly by the Host.';

  return (
    <section
      aria-label="Cancellation policy"
      className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-3 text-[12px] ${
        isNonRefundable
          ? 'border-amber-500/25 bg-amber-500/8 text-amber-950'
          : 'border-border bg-secondary/60 text-foreground'
      }`}
    >
      {isNonRefundable ? (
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
