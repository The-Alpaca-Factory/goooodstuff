import { useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface QrChangedNoticeProps {
  hasNewQr: boolean;
  disabled: boolean;
  // A new value moves focus here again
  focusKey: number;
  onPaidOldQr: () => void;
  onShowNewQr: () => void;
}

export function QrChangedNotice({
  hasNewQr,
  disabled,
  focusKey,
  onPaidOldQr,
  onShowNewQr,
}: QrChangedNoticeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useBookingTranslation();
  // It can appear off screen after a failed submit: focus scrolls to it and has it read out
  useEffect(() => ref.current?.focus(), [focusKey]);

  const buttonClass =
    'rounded-xl border border-border bg-background px-3 py-2.5 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50';

  return (
    <div
      ref={ref}
      role="group"
      tabIndex={-1}
      aria-labelledby="qr-changed-title"
      aria-describedby="qr-changed-help"
      className="rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-3 text-[12px] text-amber-950"
    >
      <p id="qr-changed-title" className="flex items-start gap-2 font-bold">
        <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t('pay.qrChangedTitle')}
      </p>
      <p id="qr-changed-help" className="mt-0.5 text-amber-900/85">
        {t('pay.qrChangedHelp')}
      </p>
      <div className="mt-2.5 grid grid-cols-1 gap-2">
        <button
          type="button"
          onClick={onPaidOldQr}
          disabled={disabled}
          className={buttonClass}
        >
          {t('pay.paidOldQr')}
        </button>
        <button
          type="button"
          onClick={onShowNewQr}
          disabled={disabled}
          className={buttonClass}
        >
          {hasNewQr ? t('pay.showNewQr') : t('pay.notPaid')}
        </button>
      </div>
    </div>
  );
}
