import { useEffect, useRef, useState, type RefObject } from 'react';
import { QrCode } from 'lucide-react';
import type { PromptPayQrConfig } from '../../../shared/types';
import { describePromptPayTarget } from '../../utils/promptpayQr';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface ConfirmQrChangeModalProps {
  savedQr: PromptPayQrConfig;
  nextQr: PromptPayQrConfig;
  onCancel: () => void;
  onConfirm: () => void;
  // The opener is disabled during validation, so the focused element at mount is the page body
  returnFocusRef: RefObject<HTMLElement | null>;
}

// Longer than the gap between the taps of a double tap
const TAP_SHIELD_MS = 400;

function accountText({ promptPayTarget }: PromptPayQrConfig) {
  return promptPayTarget
    ? describePromptPayTarget(promptPayTarget)
    : 'The account could not be read. You will need to review Bookings paid to it.';
}

export function ConfirmQrChangeModal({
  savedQr,
  nextQr,
  onCancel,
  onConfirm,
  returnFocusRef,
}: ConfirmQrChangeModalProps) {
  const { t } = useHostListingTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;
  // A second tap can arrive before the dialog is gone
  const confirmed = useRef(false);
  const confirmOnce = () => {
    if (confirmed.current) return;
    confirmed.current = true;
    onConfirm();
  };
  // The second tap of a double tap must not cancel or confirm the dialog that the first one opened
  const [shielded, setShielded] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShielded(false), TAP_SHIELD_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const returnTo = returnFocusRef.current;
    const buttons = () => [
      ...panelRef.current!.querySelectorAll<HTMLButtonElement>('button'),
    ];
    // Cancel gets the focus, so a stray Enter never saves
    buttons().at(-1)?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancelRef.current();
      if (e.key !== 'Tab') return;
      const items = buttons();
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = index + (e.shiftKey ? -1 : 1);
      if (index === -1 || next < 0 || next >= items.length) {
        e.preventDefault();
        items.at(e.shiftKey ? -1 : 0)?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      returnTo?.focus();
    };
  }, [returnFocusRef]);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-qr-change-title"
      aria-describedby="confirm-qr-change-details"
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center">
        <div
          aria-hidden="true"
          onClick={onCancel}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />

        <div
          ref={panelRef}
          className="relative z-10 max-h-full w-full overflow-y-auto rounded-[28px] bg-background p-6 shadow-2xl"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-promptpay/10 text-promptpay">
            <QrCode size={22} aria-hidden="true" />
          </div>

          <h2
            id="confirm-qr-change-title"
            className="gs-title mt-4 text-[28px] text-foreground"
          >
            {t('qrChange.title')}
          </h2>

          <div id="confirm-qr-change-details">
            <dl className="mt-4 space-y-3 rounded-2xl bg-secondary px-4 py-3 text-[13px]">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  {t('qrChange.old')}
                </dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {hostErrorText(accountText(savedQr))}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
                  {t('qrChange.new')}
                </dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {hostErrorText(accountText(nextQr))}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-[14px] leading-relaxed text-muted-foreground">
              {t('qrChange.body')}
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={confirmOnce}
              className="gs-btn w-full bg-brand text-brand-foreground hover:brightness-[0.98]"
            >
              {t('qrChange.confirm')}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="gs-btn w-full border border-border bg-background text-foreground hover:bg-secondary"
            >
              {t('qrChange.cancel')}
            </button>
          </div>
        </div>
      </div>
      {shielded && (
        <div
          data-testid="tap-shield"
          aria-hidden="true"
          className="absolute inset-0 z-20"
        />
      )}
    </div>
  );
}
