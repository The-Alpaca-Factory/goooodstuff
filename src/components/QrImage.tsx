import { AlertCircle, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface QrImageProps {
  // Missing while the signed link loads
  src: string | undefined;
  failed: boolean;
  onError: () => void;
  // Asks for the link again after it failed
  onRetry: () => void;
  alt: string;
  size: number;
  className: string;
}

export function QrImage({
  src,
  failed,
  onError,
  onRetry,
  alt,
  size,
  className,
}: QrImageProps) {
  const { t } = useTranslation('common');
  if (!src && failed) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center gap-2 rounded-xl bg-white px-3 text-center text-muted-foreground`}
      >
        <AlertCircle size={24} aria-hidden="true" />
        <p role="alert" className="text-[12px] leading-snug">
          {t('qr.failed')}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-xl border border-border bg-background px-4 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
        >
          {t('tryAgain')}
        </button>
      </div>
    );
  }
  if (!src) {
    return (
      <div
        role="status"
        aria-label={t('qr.loading')}
        className={`${className} flex items-center justify-center rounded-xl bg-white text-muted-foreground`}
      >
        <Loader2 size={24} className="animate-spin" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      onError={onError}
      className={`${className} rounded-xl bg-white object-contain`}
    />
  );
}
