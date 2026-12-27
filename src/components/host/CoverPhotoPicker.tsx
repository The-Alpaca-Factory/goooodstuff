import { useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, ImagePlus, Loader2, Star, Upload, X } from 'lucide-react';
import { uploadListingAsset } from '../../services/hostListingsService';
import { useAuthSession } from '../../store/auth';
import type { ListingImage } from '../../../shared/types';
import {
  compressListingPhotoToDataUrl,
  MAX_LISTING_PHOTOS,
} from '../../utils/imageResize';
import { FILE_REFUSED_MESSAGE, type StartUpload } from './useUploadTracker';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface CoverPhotoPickerProps {
  images: ListingImage[];
  /** An update, not a list: an upload ends after later removes and cover changes */
  onChange: (update: (current: ListingImage[]) => ListingImage[]) => void;
  onUploadStart: StartUpload;
  isSaving: boolean;
  error?: string;
}

export function CoverPhotoPicker({
  images,
  onChange,
  onUploadStart,
  isSaving,
  error,
}: CoverPhotoPickerProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);

  const { t } = useHostListingTranslation();
  const { user } = useAuthSession();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const remainingSlots = Math.max(0, MAX_LISTING_PHOTOS - images.length);
  const canAddMore = remainingSlots > 0;
  const isUploading = uploadingCount > 0;

  const handleRemove = (index: number) => {
    setSelectionNotice(null);
    onChange((current) => current.filter((_, i) => i !== index));
  };

  const handleMakeCover = (index: number) => {
    if (index <= 0 || index >= images.length) return;
    onChange((current) => [
      current[index],
      ...current.filter((_, i) => i !== index),
    ]);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    // Taken before any wait: these files are only for the User who picked them
    const ownerId = user?.id ?? '';
    const selectedFiles = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    setUploadError(null);
    setSkippedCount(0);
    setSelectionNotice(null);

    if (remainingSlots <= 0) {
      setSelectionNotice(t('photos.max', { max: MAX_LISTING_PHOTOS }));
      return;
    }

    let filesToProcess = selectedFiles;
    if (selectedFiles.length > remainingSlots) {
      setSelectionNotice(
        images.length === 0
          ? t('photos.firstOnly', { max: MAX_LISTING_PHOTOS })
          : t('photos.someOnly', {
              selected: selectedFiles.length,
              count: remainingSlots,
              max: MAX_LISTING_PHOTOS,
            }),
      );
      filesToProcess = selectedFiles.slice(0, remainingSlots);
    }

    const imageFiles = filesToProcess.filter((file) =>
      file.type.startsWith('image/'),
    );
    const skippedNonImages = filesToProcess.length - imageFiles.length;
    if (imageFiles.length === 0) {
      setUploadError('Please choose image files (JPG, PNG, or WebP).');
      return;
    }

    const finishUpload = onUploadStart();
    if (!finishUpload) {
      setUploadError(FILE_REFUSED_MESSAGE);
      return;
    }
    setUploadingCount(imageFiles.length);
    const uploadedImages: ListingImage[] = [];
    let firstFailure: string | null = null;

    try {
      for (const file of imageFiles) {
        try {
          const dataUrl = await compressListingPhotoToDataUrl(file);
          const uploaded = await uploadListingAsset(
            ownerId,
            'listing-covers',
            dataUrl,
            file.name,
          );
          if (uploaded.error || !uploaded.url) {
            firstFailure ??=
              uploaded.error || 'Failed to upload photo to storage.';
            continue;
          }
          const cleanName = file.name
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .trim();
          uploadedImages.push({
            url: uploaded.url,
            alt: cleanName || 'Uploaded workshop photo',
          });
        } catch (err) {
          firstFailure ??=
            err instanceof Error ? err.message : 'Failed to process image.';
        }
      }

      if (uploadedImages.length > 0) {
        onChange((current) =>
          [...current, ...uploadedImages].slice(0, MAX_LISTING_PHOTOS),
        );
      }

      if (firstFailure) {
        setUploadError(firstFailure);
      } else if (skippedNonImages > 0) {
        setSkippedCount(skippedNonImages);
      }
    } finally {
      setUploadingCount(0);
      finishUpload();
    }
  };

  return (
    <div className="space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        aria-label={t('photos.input')}
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      {images.length > 0 && (
        <div className="grid grid-cols-3 gap-2.5">
          {images.map((photo, idx) => (
            <div
              key={`${photo.url.slice(0, 48)}-${idx}`}
              className="group relative aspect-[4/5] overflow-hidden rounded-2xl border border-border bg-secondary"
            >
              <img
                src={photo.url}
                alt={photo.alt}
                className="h-full w-full object-cover"
              />

              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleRemove(idx)}
                aria-label={t('photos.remove', { number: idx + 1 })}
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-white shadow-xs transition hover:bg-destructive active:scale-95 disabled:opacity-50"
              >
                <X size={13} strokeWidth={2.5} />
              </button>

              {idx === 0 ? (
                <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-brand-foreground shadow-xs">
                  <Star size={10} fill="currentColor" />
                  {t('photos.cover')}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleMakeCover(idx)}
                  className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/80 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs transition hover:bg-ink active:scale-95 disabled:opacity-50"
                >
                  {t('photos.makeCover')}
                </button>
              )}
            </div>
          ))}

          {canAddMore && (
            <button
              type="button"
              disabled={isUploading || isSaving}
              onClick={() => fileInputRef.current?.click()}
              aria-label={t('photos.addMoreLabel')}
              className="flex aspect-[4/5] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border bg-secondary/40 px-2 text-center transition hover:border-ink/40 hover:bg-secondary/70 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading ? (
                <Loader2 size={20} className="animate-spin text-foreground" />
              ) : (
                <ImagePlus size={20} className="text-muted-foreground" />
              )}
              <span className="text-[11px] font-bold text-foreground">
                {isUploading ? t('photos.uploading') : t('photos.addMore')}
              </span>
            </button>
          )}
        </div>
      )}

      {images.length === 0 && (
        <button
          type="button"
          disabled={isUploading || isSaving}
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center rounded-3xl border-2 border-dashed border-border bg-secondary/35 px-4 py-7 text-center transition hover:border-ink/40 hover:bg-secondary/55 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/20 text-brand-foreground">
            {isUploading ? (
              <Loader2 size={22} className="animate-spin" />
            ) : (
              <Upload size={22} />
            )}
          </div>
          <p className="mt-3 text-[14px] font-bold text-foreground">
            {isUploading
              ? t('photos.uploadingCount', { count: uploadingCount })
              : t('photos.addFromRoll')}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {t('photos.rollHint', { max: MAX_LISTING_PHOTOS })}
          </p>
        </button>
      )}

      {selectionNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-2xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-950"
        >
          <AlertCircle size={14} className="mt-0.5 shrink-0 text-amber-700" />
          <span>{selectionNotice}</span>
        </div>
      )}

      {(uploadError || skippedCount > 0) && (
        <p role="alert" className="text-[12px] font-semibold text-destructive">
          {uploadError
            ? hostErrorText(uploadError)
            : t('photos.skipped', { count: skippedCount })}
        </p>
      )}

      {error && (
        <p role="alert" className="text-[12px] font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
