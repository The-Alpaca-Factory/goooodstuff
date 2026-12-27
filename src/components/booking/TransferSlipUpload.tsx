import { useLanguage } from '../../i18n/useLanguage';
import type { ChangeEvent, RefObject } from 'react';
import {
  AlertCircle,
  ImagePlus,
  Loader2,
  Lock,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { SelectedBookingOption } from '../../../shared/types';
import { formatPartySummary } from '../../../shared/utils/format';
import { formatBytes, type PreparedSlip } from '../../utils/transferSlip';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { bookingErrorText, filledText } from './bookingText';

export interface SlipGateNotice {
  reason: 'no_qr' | 'in_use';
  canTryAnother: boolean;
  onTryAnother: () => void;
  onSendAnyway: () => void;
}

interface TransferSlipUploadProps {
  adults: number;
  youths: number;
  selectedOptions?: SelectedBookingOption[];
  hostName: string;
  preparedSlip: PreparedSlip | null;
  processingSlip: boolean;
  slipError: string | null;
  isSubmitting: boolean;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
  gateNotice?: SlipGateNotice | null;
}

export function TransferSlipUpload({
  adults,
  youths,
  selectedOptions,
  hostName,
  preparedSlip,
  processingSlip,
  slipError,
  isSubmitting,
  fileInputRef,
  onFileChange,
  onRemove,
  gateNotice = null,
}: TransferSlipUploadProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  return (
    <section
      aria-label={t('slip.uploadTitle')}
      className="rounded-[24px] border border-border bg-card p-4 shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-bold text-foreground">
            {t('slip.uploadTitle')}
          </h2>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {t('slip.uploadHint', {
              party: formatPartySummary(
                { adults, youths, selectedOptions },
                language,
              ),
            })}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
          {t('slip.required')}
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/*"
        onChange={onFileChange}
        className="sr-only"
        aria-label={t('slip.choose')}
      />

      {processingSlip ? (
        <div className="mt-3 flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-secondary/45 py-8 text-center">
          <Loader2
            size={22}
            className="animate-spin text-muted-foreground"
            aria-hidden="true"
          />
          <p className="text-[12px] font-semibold text-muted-foreground">
            {t('slip.optimizing')}
          </p>
        </div>
      ) : preparedSlip ? (
        <div className="mt-3 space-y-2.5">
          <div className="relative overflow-hidden rounded-2xl border border-border bg-secondary/30 p-2">
            <img
              src={preparedSlip.previewUrl}
              alt={t('slip.preview')}
              decoding="async"
              className="mx-auto max-h-64 w-auto rounded-xl object-contain"
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-secondary/70 px-3 py-2 text-[12px]">
            <span className="min-w-0 truncate font-semibold text-foreground">
              {preparedSlip.filename}
            </span>
            <span className="shrink-0 font-mono text-[11px] font-bold text-muted-foreground">
              {formatBytes(preparedSlip.sizeBytes)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
            >
              <RefreshCw size={13} aria-hidden="true" />
              {t('slip.replace')}
            </button>
            <button
              type="button"
              onClick={onRemove}
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-destructive/25 bg-background px-3 py-2 text-[12px] font-bold text-destructive transition hover:bg-destructive/5 active:scale-[0.98] disabled:opacity-50"
            >
              <Trash2 size={13} aria-hidden="true" />
              {t('slip.remove')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-3 flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-secondary/35 px-4 py-6 text-center transition hover:border-ink/40 hover:bg-secondary/60 active:scale-[0.99]"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-foreground shadow-2xs">
            <ImagePlus size={20} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[13px] font-bold text-foreground">
              {t('slip.tap')}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t('slip.formats')}
            </p>
          </div>
        </button>
      )}

      {gateNotice && !processingSlip && (
        <div
          role="alert"
          data-testid="slip-gate-notice"
          className="mt-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-3 text-[12px] text-amber-950"
        >
          <p className="font-bold">
            {gateNotice.reason === 'in_use' ? t('slip.inUse') : t('slip.noQr')}
          </p>
          <p className="mt-0.5 text-amber-900/85">{t('slip.hostCanReview')}</p>
          <div className="mt-2.5 grid grid-cols-1 gap-2">
            {gateNotice.canTryAnother && (
              <button
                type="button"
                onClick={gateNotice.onTryAnother}
                disabled={isSubmitting}
                className="rounded-xl border border-border bg-background px-3 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
              >
                {t('slip.uploadDifferent')}
              </button>
            )}
            <button
              type="button"
              onClick={gateNotice.onSendAnyway}
              disabled={isSubmitting}
              className="rounded-xl border border-border bg-background px-3 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
            >
              {t('slip.sendAnyway')}
            </button>
          </div>
        </div>
      )}

      <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Lock size={12} className="shrink-0" aria-hidden="true" />
        {t('slip.private', {
          hostName: filledText(t, 'hostName', hostName),
        })}
      </p>

      {slipError && (
        <p className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold text-destructive">
          <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
          {bookingErrorText(t, slipError)}
        </p>
      )}
    </section>
  );
}
