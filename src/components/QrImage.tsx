import { AlertCircle, Loader2 } from 'lucide-react';

interface QrImageProps {
  // Missing while the signed link loads
  src: string | undefined;
  failed: boolean;
  onError: () => void;
  alt: string;
  size: number;
  className: string;
}

export function QrImage({
  src,
  failed,
  onError,
  alt,
  size,
  className,
}: QrImageProps) {
  if (!src) {
    return (
      <div
        role="status"
        aria-label={failed ? 'QR image unavailable' : 'Loading QR image'}
        className={`${className} flex items-center justify-center rounded-xl bg-white text-muted-foreground`}
      >
        {failed ? (
          <AlertCircle size={24} aria-hidden="true" />
        ) : (
          <Loader2 size={24} className="animate-spin" aria-hidden="true" />
        )}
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
