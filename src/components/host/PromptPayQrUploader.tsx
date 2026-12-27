import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertTriangle, QrCode, RefreshCw, Trash2, Upload } from 'lucide-react';
import { uploadListingAsset } from '../../services/hostListingsService';
import { useAuthSession } from '../../store/auth';
import { PRIVATE_QR_BUCKET } from '../../services/paymentQrService';
import { useQrImageLink } from '../../hooks/useQrImageLink';
import { QrImage } from '../QrImage';
import type { PromptPayQrConfig } from '../../../shared/types';
import {
  describePromptPayTarget,
  promptPayIdMirror,
  parsePromptPayQr,
} from '../../utils/promptpayQr';
import {
  JPEG_MIME,
  PNG_MIME,
  resizeImageToCanvas,
} from '../../utils/imageResize';
import { decodeSlipQrText } from '../../utils/slipQr';
import { FILE_REFUSED_MESSAGE, type StartUpload } from './useUploadTracker';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { hostErrorText } from '../../i18n/hostText';

const MAX_QR_DIMENSION = 640;
const MAX_PNG_DATA_URL_LENGTH = 180_000;
const QR_JPEG_QUALITY = 0.92;

interface PromptPayQrUploaderProps {
  value: PromptPayQrConfig | null;
  onChange: (next: PromptPayQrConfig | null) => void;
  onUploadStart: StartUpload;
  isSaving: boolean;
  badgeText?: string;
  accountNamePlaceholder?: string;
  idPrefix?: string;
  error?: string;
  hintText?: string;
}

const FIXED_AMOUNT_ERROR =
  'This QR has a fixed amount. Upload your static PromptPay QR from your bank app.';
const UNREADABLE_WARNING =
  'We could not read this QR. Bookings paid to it will need your review.';

// Not fetch(): the CSP blocks data: URLs in connect-src
function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const bytes = Uint8Array.from(atob(base64 ?? ''), (c) => c.charCodeAt(0));
  return new Blob([bytes], {
    type: /^data:([^;]+)/.exec(header ?? '')?.[1] ?? 'image/png',
  });
}

async function readQrText(file: File, optimizedDataUrl: string) {
  const original = await decodeSlipQrText(file);
  if (original) return original;
  try {
    return await decodeSlipQrText(dataUrlToBlob(optimizedDataUrl));
  } catch {
    return null;
  }
}

export async function optimizeQrImageToDataUrl(file: File): Promise<string> {
  const canvas = await resizeImageToCanvas(file, {
    maxDimension: MAX_QR_DIMENSION,
    smoothOnDownscale: true,
    errors: {
      read: 'Could not read selected file.',
      invalid: 'Invalid image data.',
      decode: 'Please choose a valid PNG, JPG, or WebP QR image.',
      noContext: 'Canvas processing is unavailable.',
    },
  });
  try {
    const pngUrl = canvas.toDataURL(PNG_MIME);
    if (pngUrl.length <= MAX_PNG_DATA_URL_LENGTH) return pngUrl;
    return canvas.toDataURL(JPEG_MIME, QR_JPEG_QUALITY);
  } catch {
    throw new Error('Could not process this QR image.');
  }
}

export function PromptPayQrUploader({
  value,
  onChange,
  onUploadStart,
  isSaving,
  badgeText,
  accountNamePlaceholder = 'Panisara Studio',
  idPrefix = 'promptpay-qr',
  error,
  hintText,
}: PromptPayQrUploaderProps) {
  const { t } = useHostListingTranslation();
  const { user } = useAuthSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const accountNameRef = useRef<HTMLInputElement>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [draftAccountName, setDraftAccountName] = useState(
    value?.accountName ?? '',
  );
  const [warning, setWarning] = useState<string | null>(null);

  // Keep local inputs synchronized when value changes externally (e.g. modal open / edit sync)
  useEffect(() => {
    const incomingName = value?.accountName ?? '';
    setDraftAccountName((prev) =>
      prev.trim() === incomingName ? prev : incomingName,
    );
  }, [value?.qrImageUrl, value?.accountName]);

  const hasQr = Boolean(value?.qrImageUrl);
  const preview = useQrImageLink(value?.qrImageUrl);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    // Taken before any wait: this file is only for the User who picked it
    const ownerId = user?.id ?? '';
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setWarning(null);
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload an image file (PNG, JPG, or WebP).');
      return;
    }

    const finishUpload = onUploadStart();
    if (!finishUpload) {
      setUploadError(FILE_REFUSED_MESSAGE);
      return;
    }
    setIsProcessing(true);
    try {
      const optimizedDataUrl = await optimizeQrImageToDataUrl(file);
      const text = await readQrText(file, optimizedDataUrl);
      const parsed = text ? parsePromptPayQr(text) : null;
      if (parsed && 'error' in parsed) {
        if (parsed.error === 'fixed_amount' || parsed.error === 'dynamic') {
          setUploadError(FIXED_AMOUNT_ERROR);
          return;
        }
      }
      const target = parsed && 'type' in parsed ? parsed : undefined;
      if (!target) setWarning(UNREADABLE_WARNING);
      const uploaded = await uploadListingAsset(
        ownerId,
        PRIVATE_QR_BUCKET,
        optimizedDataUrl,
        file.name,
      );
      if (uploaded.error || !uploaded.url) {
        setUploadError(
          uploaded.error || 'Failed to upload Static PromptPay QR to storage.',
        );
        return;
      }
      const qrImageUrl = uploaded.url;
      onChange({
        qrImageUrl,
        // The DOM value: the name can change while the upload runs
        accountName: accountNameRef.current?.value.trim() || undefined,
        ...(target
          ? {
              promptPayTarget: target,
              ...(promptPayIdMirror(target)
                ? { promptPayId: promptPayIdMirror(target)! }
                : {}),
            }
          : {}),
      });
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to process QR image.',
      );
    } finally {
      setIsProcessing(false);
      finishUpload();
    }
  };

  const handleAccountNameChange = (nextName: string) => {
    setDraftAccountName(nextName);
    if (value?.qrImageUrl) {
      onChange({
        ...value,
        accountName: nextName.trim() || undefined,
      });
    }
  };

  const handleRemove = () => {
    setUploadError(null);
    setDraftAccountName('');
    setWarning(null);
    onChange(null);
  };

  const accountNameId = `${idPrefix}-account-name`;

  return (
    <div className="space-y-3.5">
      {/* Always-mounted file input so both Upload and Replace QR trigger cleanly */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        aria-label={t('qr.input')}
        onChange={handleFileChange}
        className="hidden"
      />

      {hasQr && value ? (
        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-2xs">
          <div className="flex items-center justify-between bg-promptpay px-4 py-2 text-white">
            <div className="flex items-center gap-1.5">
              <QrCode size={13} className="text-sky-300" aria-hidden="true" />
              <span className="text-[10px] font-bold uppercase tracking-[0.14em]">
                THAI QR · PromptPay
              </span>
            </div>
            {badgeText ? (
              <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold text-brand-foreground">
                {badgeText}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                {t('qr.static')}
              </span>
            )}
          </div>

          <div className="p-4">
            <div className="flex flex-col items-center">
              <div className="rounded-2xl border border-border bg-white p-2.5 shadow-2xs">
                <QrImage
                  src={preview.src}
                  failed={preview.failed}
                  onError={preview.reload}
                  onRetry={preview.retry}
                  alt={t('qr.preview')}
                  size={176}
                  className="h-44 w-44"
                />
              </div>

              <div className="mt-3.5 grid w-full grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isProcessing || isSaving}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary/70 px-3 py-2.5 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>
                    {isProcessing ? t('qr.uploading') : t('qr.replace')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleRemove}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-[12px] font-bold text-destructive transition hover:bg-destructive/10 active:scale-[0.98] disabled:opacity-50"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>{t('qr.remove')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={isProcessing || isSaving}
          onClick={() => fileInputRef.current?.click()}
          className={`flex w-full flex-col items-center justify-center rounded-3xl border-2 border-dashed bg-card px-4 py-6 text-center transition hover:border-promptpay/50 hover:bg-secondary/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 ${
            error ? 'border-destructive' : 'border-border'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-promptpay/10 text-promptpay">
            {isProcessing ? (
              <RefreshCw size={20} className="animate-spin" />
            ) : (
              <Upload size={20} />
            )}
          </div>
          <p className="mt-2.5 text-[14px] font-bold text-foreground">
            {isProcessing ? t('qr.uploadingImage') : t('qr.upload')}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {t('qr.uploadHint')}
          </p>
        </button>
      )}

      {(uploadError || error) && (
        <p
          role="alert"
          data-field-error
          className="text-[12px] font-semibold text-destructive"
        >
          {uploadError ? hostErrorText(uploadError) : error}
        </p>
      )}

      {warning && (
        <p
          role="status"
          className="flex items-start gap-1.5 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-[12px] font-semibold text-amber-950"
        >
          <AlertTriangle
            size={14}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          {hostErrorText(warning)}
        </p>
      )}

      {hasQr && value && !warning && (
        <p
          data-testid="promptpay-target-line"
          className="rounded-2xl bg-secondary/70 px-3.5 py-2.5 text-[12px] font-semibold text-foreground"
        >
          {value.promptPayTarget
            ? hostErrorText(describePromptPayTarget(value.promptPayTarget))
            : hostErrorText(UNREADABLE_WARNING)}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label
            htmlFor={accountNameId}
            className="block text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('qr.accountName')}
          </label>
          <input
            ref={accountNameRef}
            id={accountNameId}
            type="text"
            value={draftAccountName}
            onChange={(e) => handleAccountNameChange(e.target.value)}
            placeholder={accountNamePlaceholder}
            className="mt-1.5 w-full rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13px] font-medium text-foreground placeholder:text-muted-foreground/65 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
          />
        </div>
      </div>

      <p className="rounded-2xl bg-secondary/70 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
        {hintText || t('qr.defaultHint')}
      </p>
    </div>
  );
}
