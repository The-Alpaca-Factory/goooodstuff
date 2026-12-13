import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertTriangle, QrCode, RefreshCw, Trash2, Upload } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { uploadListingAsset } from '../../services/hostListingsService';
import type { PromptPayQrConfig } from '../../types';
import {
  describePromptPayTarget,
  promptPayIdMirror,
  parsePromptPayQr,
} from '../../utils/promptpayQr';
import { decodeSlipQrText } from '../../utils/slipQr';

const MAX_QR_DIMENSION = 640;
const MAX_PNG_DATA_URL_LENGTH = 180_000;
const QR_JPEG_QUALITY = 0.92;

interface PromptPayQrUploaderProps {
  value: PromptPayQrConfig | null;
  onChange: (next: PromptPayQrConfig | null) => void;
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

export function optimizeQrImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Invalid image data.'));
        return;
      }

      const img = new Image();
      img.onerror = () =>
        reject(new Error('Please choose a valid PNG, JPG, or WebP QR image.'));
      img.onload = () => {
        const { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) {
          reject(new Error('Could not read image dimensions.'));
          return;
        }

        const scale = Math.min(1, MAX_QR_DIMENSION / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas processing is unavailable.'));
          return;
        }

        // Crisp white backing so transparent PNG QRs stay scannable on any theme
        // Canvas 2D cannot read CSS variables
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = scale < 1;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        try {
          const pngUrl = canvas.toDataURL('image/png');
          if (pngUrl.length <= MAX_PNG_DATA_URL_LENGTH) {
            resolve(pngUrl);
            return;
          }
          const jpegUrl = canvas.toDataURL('image/jpeg', QR_JPEG_QUALITY);
          resolve(jpegUrl);
        } catch {
          reject(new Error('Could not process this QR image.'));
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function PromptPayQrUploader({
  value,
  onChange,
  badgeText,
  accountNamePlaceholder = 'Panisara Studio',
  idPrefix = 'promptpay-qr',
  error,
  hintText,
}: PromptPayQrUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setWarning(null);
    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload an image file (PNG, JPG, or WebP).');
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
      let qrImageUrl = optimizedDataUrl;
      if (isSupabaseConfigured) {
        const uploaded = await uploadListingAsset(
          'promptpay-qrs',
          optimizedDataUrl,
          file.name,
        );
        if (uploaded.error || !uploaded.url) {
          setUploadError(
            uploaded.error ||
              'Failed to upload Static PromptPay QR to storage.',
          );
          return;
        }
        qrImageUrl = uploaded.url;
      }
      onChange({
        qrImageUrl,
        accountName: draftAccountName.trim() || undefined,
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
        aria-label="Upload PromptPay QR image"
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
                Static QR
              </span>
            )}
          </div>

          <div className="p-4">
            <div className="flex flex-col items-center">
              <div className="rounded-2xl border border-border bg-white p-2.5 shadow-2xs">
                <img
                  src={value.qrImageUrl}
                  alt="Uploaded PromptPay QR preview"
                  width={176}
                  height={176}
                  className="h-44 w-44 rounded-xl bg-white object-contain"
                />
              </div>

              <div className="mt-3.5 grid w-full grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-secondary/70 px-3 py-2.5 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
                >
                  <RefreshCw size={13} aria-hidden="true" />
                  <span>
                    {isProcessing
                      ? isSupabaseConfigured
                        ? 'Uploading...'
                        : 'Optimizing...'
                      : 'Replace QR'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-destructive/25 bg-destructive/5 px-3 py-2.5 text-[12px] font-bold text-destructive transition hover:bg-destructive/10 active:scale-[0.98]"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={isProcessing}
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
            {isProcessing
              ? isSupabaseConfigured
                ? 'Uploading QR image...'
                : 'Optimizing QR image...'
              : 'Upload your PromptPay QR code'}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            PNG, JPG, or screenshot from your Thai banking app · auto-sharpened
          </p>
        </button>
      )}

      {(uploadError || error) && (
        <p role="alert" className="text-[12px] font-semibold text-destructive">
          {uploadError || error}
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
          {warning}
        </p>
      )}

      {hasQr && value && !warning && (
        <p
          data-testid="promptpay-target-line"
          className="rounded-2xl bg-secondary/70 px-3.5 py-2.5 text-[12px] font-semibold text-foreground"
        >
          {value.promptPayTarget
            ? describePromptPayTarget(value.promptPayTarget)
            : UNREADABLE_WARNING}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label
            htmlFor={accountNameId}
            className="block text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground"
          >
            Account / Recipient Name
          </label>
          <input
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
        {hintText ||
          'Shown as a Static PromptPay QR on checkout — guests scan and enter the booking total.'}
      </p>
    </div>
  );
}
