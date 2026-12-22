import { useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, ImagePlus, Loader2, Star, Upload, X } from 'lucide-react';
import { uploadListingAsset } from '../../services/hostListingsService';
import type { ListingImage } from '../../types';
import {
  compressListingPhotoToDataUrl,
  MAX_LISTING_PHOTOS,
} from '../../utils/imageResize';
import { FILE_REFUSED_MESSAGE, type StartUpload } from './useUploadTracker';

interface CoverPhotoPickerProps {
  images: ListingImage[];
  onChange: (images: ListingImage[]) => void;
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

  const fileInputRef = useRef<HTMLInputElement>(null);

  const remainingSlots = Math.max(0, MAX_LISTING_PHOTOS - images.length);
  const canAddMore = remainingSlots > 0;
  const isUploading = uploadingCount > 0;

  const handleRemove = (index: number) => {
    setSelectionNotice(null);
    onChange(images.filter((_, i) => i !== index));
  };

  const handleMakeCover = (index: number) => {
    if (index <= 0 || index >= images.length) return;
    const chosen = images[index];
    const rest = images.filter((_, i) => i !== index);
    onChange([chosen, ...rest]);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    setUploadError(null);
    setSelectionNotice(null);

    if (remainingSlots <= 0) {
      setSelectionNotice(
        `Maximum ${MAX_LISTING_PHOTOS} photos reached. Remove one to add another.`,
      );
      return;
    }

    let filesToProcess = selectedFiles;
    if (selectedFiles.length > remainingSlots) {
      setSelectionNotice(
        images.length === 0
          ? `You can upload up to ${MAX_LISTING_PHOTOS} photos. Added the first ${MAX_LISTING_PHOTOS}.`
          : `You selected ${selectedFiles.length} photos, but only ${remainingSlots} more ${
              remainingSlots === 1 ? 'slot is' : 'slots are'
            } available (max ${MAX_LISTING_PHOTOS}). Added the first ${remainingSlots}.`,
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
        onChange([...images, ...uploadedImages].slice(0, MAX_LISTING_PHOTOS));
      }

      if (firstFailure) {
        setUploadError(firstFailure);
      } else if (skippedNonImages > 0) {
        setUploadError(
          `Skipped ${skippedNonImages} non-image ${
            skippedNonImages === 1 ? 'file' : 'files'
          }.`,
        );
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
        aria-label="Upload workshop photos"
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
                aria-label={`Remove photo ${idx + 1}`}
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-white shadow-xs transition hover:bg-destructive active:scale-95 disabled:opacity-50"
              >
                <X size={13} strokeWidth={2.5} />
              </button>

              {idx === 0 ? (
                <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-brand-foreground shadow-xs">
                  <Star size={10} fill="currentColor" />
                  Cover
                </span>
              ) : (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleMakeCover(idx)}
                  className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/80 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs transition hover:bg-ink active:scale-95 disabled:opacity-50"
                >
                  Make cover
                </button>
              )}
            </div>
          ))}

          {canAddMore && (
            <button
              type="button"
              disabled={isUploading || isSaving}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Add more photos"
              className="flex aspect-[4/5] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border bg-secondary/40 px-2 text-center transition hover:border-ink/40 hover:bg-secondary/70 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading ? (
                <Loader2 size={20} className="animate-spin text-foreground" />
              ) : (
                <ImagePlus size={20} className="text-muted-foreground" />
              )}
              <span className="text-[11px] font-bold text-foreground">
                {isUploading ? 'Uploading...' : 'Add more'}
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
              ? `Uploading ${uploadingCount} ${
                  uploadingCount === 1 ? 'photo' : 'photos'
                }...`
              : 'Add photos from camera roll'}
          </p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            1–{MAX_LISTING_PHOTOS} portrait (4:5) photos · First photo is your
            Cover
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

      {uploadError && (
        <p role="alert" className="text-[12px] font-semibold text-destructive">
          {uploadError}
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
