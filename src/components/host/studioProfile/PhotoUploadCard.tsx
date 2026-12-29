import { useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Loader2, User } from 'lucide-react';
import { uploadStudioPhoto } from '../../../services/studioService';
import { hostErrorText } from '../../../i18n/hostText';
import type { StartUpload } from '../useUploadTracker';

export interface PhotoUploadCardProps {
  photoUrl: string;
  ownerId: string | undefined;
  variant: 'studio' | 'host';
  title: string;
  emptyHint: string;
  selectedHint: string;
  uploadLabel: string;
  changeLabel: string;
  uploadingLabel: string;
  startUpload: StartUpload;
  disabled?: boolean;
  onUploaded: (url: string) => void;
}

export function PhotoUploadCard({
  photoUrl,
  ownerId,
  variant,
  title,
  emptyHint,
  selectedHint,
  uploadLabel,
  changeLabel,
  uploadingLabel,
  startUpload,
  disabled = false,
  onUploaded,
}: PhotoUploadCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !ownerId) return;

    const finishUpload = startUpload();
    if (!finishUpload) return;

    setUploading(true);
    setError(null);
    try {
      const publicUrl = await uploadStudioPhoto(ownerId, file);
      onUploaded(publicUrl);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not upload photo. Please try again.';
      setError(message);
    } finally {
      setUploading(false);
      finishUpload();
    }
  };

  const hasPhoto = Boolean(photoUrl.trim());
  const FallbackIcon = variant === 'studio' ? ImagePlus : User;

  return (
    <div className="flex min-h-[124px] items-center gap-4 rounded-[16px] border border-border bg-card p-4">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary">
        {hasPhoto ? (
          <img
            src={photoUrl}
            alt={title}
            className="h-full w-full object-cover"
          />
        ) : (
          <FallbackIcon
            size={26}
            className="text-muted-foreground"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold text-foreground">
          {title}
        </p>
        <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
          {hasPhoto ? selectedHint : emptyHint}
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleFileChange(e)}
          disabled={disabled || uploading}
          className="sr-only"
          aria-label={hasPhoto ? changeLabel : uploadLabel}
        />

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading || !ownerId}
          className="mt-2.5 inline-flex h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-[20px] border-[1.5px] border-border bg-background px-4 text-xs font-bold uppercase tracking-[0.08em] text-foreground transition hover:bg-secondary active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {uploading ? (
            <>
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              <span>{uploadingLabel}</span>
            </>
          ) : (
            <span>{hasPhoto ? changeLabel : uploadLabel}</span>
          )}
        </button>

        {error && (
          <p
            role="alert"
            className="mt-1.5 text-[12px] font-medium text-destructive"
          >
            {hostErrorText(error)}
          </p>
        )}
      </div>
    </div>
  );
}
