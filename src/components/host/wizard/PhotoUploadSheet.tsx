import type { ReactNode } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import type { ListingImage } from '../../../../shared/types';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { MAX_LISTING_PHOTOS } from '../../../utils/imageResize';

interface PhotoUploadSheetProps {
  images: ListingImage[];
  uploadingCount: number;
  // Upload errors and notices: they would be hidden behind the sheet on the step itself
  feedback: ReactNode;
  onPick: () => void;
  onRemove: (index: number) => void;
  onClose: () => void;
}

export function PhotoUploadSheet({
  images,
  uploadingCount,
  feedback,
  onPick,
  onRemove,
  onClose,
}: PhotoUploadSheetProps) {
  const { t } = useHostListingTranslation();
  const isUploading = uploadingCount > 0;
  const freeSlots = Math.max(0, MAX_LISTING_PHOTOS - images.length);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-upload-photos-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
    >
      <div className="flex max-h-full w-full max-w-[360px] flex-col gap-3 rounded-2xl bg-card py-4 shadow-xl">
        <div className="flex shrink-0 items-center justify-between gap-2 px-4">
          <button
            type="button"
            onClick={onClose}
            aria-label={t('wizard.photos.closeModal')}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-foreground transition hover:bg-secondary"
          >
            <X size={18} aria-hidden="true" />
          </button>
          <div className="min-w-0 flex-1 text-center">
            <h3
              id="wizard-upload-photos-title"
              className="text-[14px] font-bold text-foreground"
            >
              {t('wizard.photos.uploadModalTitle')}
            </h3>
            <p className="text-[12px] text-muted-foreground">
              {t('wizard.photos.used', {
                used: images.length,
                max: MAX_LISTING_PHOTOS,
              })}
            </p>
          </div>
          <span className="w-10" aria-hidden="true" />
        </div>

        {/* Safari shrinks aspect-ratio rows when the grid itself has the height limit, so this wrapper scrolls instead */}
        <div className="min-h-0 space-y-3 overflow-y-auto px-4">
          <p className="text-center text-[12px] text-muted-foreground">
            {freeSlots > 0
              ? t('wizard.photos.uploadModalBody')
              : t('photos.max', { max: MAX_LISTING_PHOTOS })}
          </p>

          {images.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {images.map((photo, idx) => (
                <div
                  key={`${photo.url.slice(0, 48)}-${idx}`}
                  className="relative aspect-[4/3] overflow-hidden rounded-xl bg-secondary"
                >
                  <img
                    src={photo.url}
                    alt={photo.alt}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => onRemove(idx)}
                    aria-label={t('photos.remove', { number: idx + 1 })}
                    className="absolute top-1.5 right-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-card/95 text-foreground shadow-xs transition hover:bg-destructive hover:text-white"
                  >
                    <X size={14} strokeWidth={2.5} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {freeSlots > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: freeSlots }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isUploading}
                  onClick={onPick}
                  aria-label={t('wizard.photos.addPhotoSlot', {
                    number: images.length + idx + 1,
                  })}
                  className="flex aspect-square cursor-pointer items-center justify-center rounded-xl border border-dashed border-muted-foreground/50 bg-secondary/40 text-muted-foreground transition hover:bg-secondary disabled:pointer-events-none disabled:opacity-60"
                >
                  {idx < uploadingCount ? (
                    <Loader2
                      size={18}
                      className="animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Plus size={18} aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="shrink-0 space-y-2 px-4 empty:hidden">
          {isUploading && (
            <p
              role="status"
              className="text-center text-[12px] font-semibold text-foreground"
            >
              {t('photos.uploadingCount', { count: uploadingCount })}
            </p>
          )}
          {feedback}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2.5 px-4 pt-1">
          <button
            type="button"
            disabled={isUploading || freeSlots === 0}
            onClick={onPick}
            className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-card px-4 text-[14px] font-bold text-foreground transition hover:bg-secondary disabled:pointer-events-none disabled:opacity-45"
          >
            {t('wizard.photos.chooseFromDevice')}
          </button>
          <button
            type="button"
            disabled={isUploading}
            onClick={onClose}
            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-brand px-6 text-[14px] font-bold text-brand-foreground transition hover:brightness-[0.98] disabled:pointer-events-none disabled:opacity-45"
          >
            {t('wizard.photos.closeModal')}
          </button>
        </div>
      </div>
    </div>
  );
}
