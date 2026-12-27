import { useLanguage } from '../../i18n/useLanguage';
import type { Ref } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Loader2,
  QrCode,
} from 'lucide-react';
import { formatPrice } from '../../../shared/utils/format';
import { QrImage } from '../QrImage';
import type { Listing } from '../../../shared/types';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { Trans } from 'react-i18next';
import { bookingErrorText, knownBookingError, filledText } from './bookingText';

const QR_LOAD_FAILED = 'Could not load the PromptPay QR.';

interface PromptPayQrCardProps {
  hostName: string;
  staticPromptPay: Listing['promptPayQr'];
  hasStaticPromptPay: boolean;
  // A signed link; missing while it loads
  imageSrc: string | undefined;
  imageFailed: boolean;
  onImageError: () => void;
  onImageRetry: () => void;
  // Why the payment details could not be read
  paymentError: string | null;
  onRetry: () => void;
  totalPrice: number;
  copiedId: boolean;
  // The action that waits for its check
  busy: 'save' | 'copy' | null;
  onSaveQr: () => void;
  onCopyId: () => void;
  ref?: Ref<HTMLElement>;
}

export function PromptPayQrCard({
  hostName,
  staticPromptPay,
  hasStaticPromptPay,
  imageSrc,
  imageFailed,
  onImageError,
  onImageRetry,
  paymentError,
  onRetry,
  totalPrice,
  copiedId,
  busy,
  onSaveQr,
  onCopyId,
  ref,
}: PromptPayQrCardProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  // A national ID is shown masked and cannot be copied
  const canCopyId = Boolean(
    staticPromptPay?.promptPayId && !staticPromptPay.promptPayIdMasked,
  );
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={t('pay.methodLabel')}
      className="space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-promptpay/10 text-promptpay">
            <QrCode size={14} aria-hidden="true" />
          </span>
          <h2 className="text-[14px] font-bold text-foreground">
            {t('pay.directTitle')}
          </h2>
        </div>
        <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
          {t('pay.cardSoon')}
        </span>
      </div>

      <div className="overflow-hidden rounded-[24px] border border-border bg-card shadow-xs">
        <div className="flex items-center justify-between bg-promptpay px-4 py-2.5 text-white">
          <div className="flex items-center gap-2">
            <span
              className="flex h-6 w-6 items-center justify-center rounded-md bg-white/15 text-sky-300"
              aria-hidden="true"
            >
              <QrCode size={14} />
            </span>
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white">
              THAI QR PAYMENT
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-extrabold tracking-tight text-promptpay">
            <span
              className="inline-block h-1.5 w-1.5 rounded-full bg-sky-500"
              aria-hidden="true"
            />
            {t('payment.promptPay')}
          </span>
        </div>

        <div className="px-4 pb-4 pt-3.5">
          {hasStaticPromptPay && staticPromptPay ? (
            <>
              <div className="flex flex-col items-center">
                <div className="rounded-2xl border border-border/90 bg-white p-2.5 shadow-2xs">
                  <QrImage
                    src={imageSrc}
                    failed={imageFailed}
                    onError={onImageError}
                    onRetry={onImageRetry}
                    alt={t('pay.qrAlt', {
                      name:
                        staticPromptPay.accountName ||
                        filledText(t, 'hostName', hostName),
                    })}
                    size={208}
                    className="h-52 w-52"
                  />
                </div>
              </div>

              <div className="mt-3 rounded-2xl border border-promptpay/15 bg-promptpay/5 px-3.5 py-2.5 text-center text-[12px] leading-snug text-promptpay">
                <Trans
                  t={t}
                  i18nKey="pay.scan"
                  values={{ amount: formatPrice(totalPrice, language) }}
                  components={{
                    bold: <strong className="font-extrabold tabular-nums" />,
                  }}
                />
              </div>

              <div className="mt-3 space-y-1.5 rounded-2xl bg-secondary/75 px-3.5 py-2.5 text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-muted-foreground">
                    {t('pay.exactAmount')}
                  </span>
                  <span className="text-[15px] font-bold tabular-nums text-foreground">
                    {formatPrice(totalPrice, language)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-muted-foreground">
                    {t('common.recipient')}
                  </span>
                  <span className="truncate font-semibold text-foreground">
                    {staticPromptPay.accountName ||
                      filledText(t, 'hostName', hostName)}
                  </span>
                </div>
                {staticPromptPay.promptPayId && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-muted-foreground">
                      {t('common.promptPayId')}
                    </span>
                    <span className="font-mono text-[12px] font-bold text-foreground">
                      {staticPromptPay.promptPayId}
                    </span>
                  </div>
                )}
              </div>

              <p className="mt-2.5 text-center text-[11px] leading-snug text-muted-foreground">
                {t('pay.banks')}
              </p>

              <div
                className={`mt-2.5 grid gap-2 ${
                  canCopyId ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <button
                  type="button"
                  onClick={onSaveQr}
                  aria-busy={busy === 'save'}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
                >
                  {busy === 'save' ? (
                    <Loader2
                      size={13}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Download size={13} aria-hidden="true" />
                  )}
                  {t('pay.saveQr')}
                </button>
                {canCopyId && (
                  <button
                    type="button"
                    onClick={onCopyId}
                    aria-busy={busy === 'copy'}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
                  >
                    {busy === 'copy' ? (
                      <Loader2
                        size={13}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : copiedId ? (
                      <Check
                        size={13}
                        className="text-success"
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy size={13} aria-hidden="true" />
                    )}
                    {t('pay.copyId')}
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center py-6 text-center">
              <AlertCircle
                size={24}
                className="text-destructive"
                aria-hidden="true"
              />
              <p className="mt-2 text-[13px] font-bold text-foreground">
                {paymentError ? t('pay.qrErrorTitle') : t('pay.qrMissingTitle')}
              </p>
              <p className="mt-1 max-w-[260px] text-[12px] text-muted-foreground">
                {paymentError
                  ? bookingErrorText(
                      t,
                      knownBookingError(paymentError, QR_LOAD_FAILED),
                    )
                  : t('pay.qrMissingBody')}
              </p>
              {paymentError && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="mt-3 rounded-xl border border-border bg-background px-4 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
                >
                  {t('common.tryAgain')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
