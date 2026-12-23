import { useLanguage } from '../../i18n/useLanguage';
import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatPrice } from '../../utils/format';
import type { UnavailableReason } from '../../utils/checkoutAvailability';

const TITLES: Record<UnavailableReason, string> = {
  removed: 'This listing is no longer open for bookings',
  gone: 'This session is no longer open',
  started: 'This session has already started',
  cancelled: 'This session was cancelled',
  full: 'This session is sold out',
  short: 'Not enough seats left',
  order: 'This order is no longer sold',
};

interface UnavailableNoticeProps {
  reason: UnavailableReason;
  party: string;
  orderProblem: string | null;
  // False for a Free Listing, which takes no Transfer Slip
  paid: boolean;
  // Undefined when the Guest was never shown a QR to pay
  paidTo?: {
    name: string;
    promptPayId?: string;
    firstAmount: number;
    amount: number;
  };
  onChoose: () => void;
}

export function UnavailableNotice({
  reason,
  party,
  orderProblem,
  paid,
  paidTo,
  onChoose,
}: UnavailableNoticeProps) {
  const language = useLanguage();
  const ref = useRef<HTMLDivElement>(null);
  const [showAccount, setShowAccount] = useState(false);
  // The QR card goes away with whatever was focused in it: focus moves here, scrolls to it and has it read out
  useEffect(() => ref.current?.focus(), []);

  const detail =
    reason === 'order'
      ? orderProblem
      : reason === 'short'
        ? `This session does not have enough seats for ${party}.`
        : null;

  return (
    <div
      ref={ref}
      role="group"
      tabIndex={-1}
      aria-labelledby="unavailable-title"
      aria-describedby="unavailable-help"
      className="rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-3.5 text-[12px] text-amber-950"
    >
      <h2
        id="unavailable-title"
        className="flex items-start gap-2 text-[14px] font-bold"
      >
        <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {TITLES[reason]}
      </h2>
      <div id="unavailable-help" className="mt-1 space-y-1 text-amber-900/85">
        {detail && <p>{detail}</p>}
        {/* A Booking may exist (a lost answer, or an earlier one), so this never says there is none */}
        <p>
          This order cannot be booked now.{' '}
          {paid
            ? 'If you already sent a Transfer Slip'
            : 'If you already booked'}
          , check{' '}
          <Link to="/bookings" className="font-bold underline">
            My Bookings
          </Link>
          {paid && ' first'}.
          {paidTo && ' If you have not paid yet, please do not pay.'}
        </p>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2">
        <button
          type="button"
          onClick={onChoose}
          className="gs-btn w-full bg-brand px-4 text-brand-foreground"
        >
          {reason === 'removed'
            ? 'Back to Discover'
            : reason === 'order'
              ? 'Change your order'
              : 'Choose another session'}
        </button>
        {paidTo && (
          <button
            type="button"
            aria-expanded={showAccount}
            onClick={() => setShowAccount((shown) => !shown)}
            className="rounded-xl border border-border bg-background px-3 py-2.5 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
          >
            I already paid
          </button>
        )}
      </div>

      <div aria-live="polite">
        {paidTo && showAccount && (
          <dl className="mt-2.5 space-y-1.5 rounded-xl bg-background px-3 py-2.5 text-foreground">
            {(paidTo.firstAmount === paidTo.amount
              ? [['Amount', paidTo.amount] as const]
              : [
                  ['Amount first shown', paidTo.firstAmount] as const,
                  ['Amount now', paidTo.amount] as const,
                ]
            ).map(([label, amount]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-bold tabular-nums">
                  {formatPrice(amount, language)}
                </dd>
              </div>
            ))}
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Recipient</dt>
              <dd className="min-w-0 text-right font-semibold wrap-anywhere">
                {paidTo.name}
              </dd>
            </div>
            {paidTo.promptPayId && (
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">PromptPay ID</dt>
                <dd className="font-mono font-bold">{paidTo.promptPayId}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </div>
  );
}
