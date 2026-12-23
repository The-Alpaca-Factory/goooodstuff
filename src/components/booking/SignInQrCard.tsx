import { QrCode } from 'lucide-react';
import { formatPrice } from '../../utils/format';
import { useOnline } from '../../hooks/useConnectivity';
import { useLanguage } from '../../i18n/useLanguage';

interface SignInQrCardProps {
  totalPrice: number;
  onSignIn: () => void;
}

export function SignInQrCard({ totalPrice, onSignIn }: SignInQrCardProps) {
  const language = useLanguage();
  const offline = !useOnline();
  return (
    <section
      aria-label="Payment method"
      className="flex flex-col items-center rounded-[24px] border border-border bg-card px-4 py-6 text-center shadow-xs"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-promptpay/10 text-promptpay">
        <QrCode size={24} aria-hidden="true" />
      </span>
      <p className="mt-3 text-[12px] font-medium text-muted-foreground">
        Booking Total
      </p>
      <p className="text-[22px] font-bold tabular-nums text-foreground">
        {formatPrice(totalPrice, language)}
      </p>
      <button
        type="button"
        onClick={onSignIn}
        disabled={offline}
        className="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-45"
      >
        Sign in to see the PromptPay QR
      </button>
    </section>
  );
}
