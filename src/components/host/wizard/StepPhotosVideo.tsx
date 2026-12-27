import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  Plus,
  Star,
  Upload,
  X,
} from 'lucide-react';
import type { ListingImage } from '../../../../shared/types';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { hostErrorText } from '../../../i18n/hostText';
import { uploadListingAsset } from '../../../services/hostListingsService';
import { useAuthSession } from '../../../store/auth';
import {
  compressListingPhotoToDataUrl,
  MAX_LISTING_PHOTOS,
} from '../../../utils/imageResize';
import { ListingVideoSection } from '../ListingVideoSection';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

const RECOMMENDED_MIN_PHOTOS = 3;

export interface StepPhotosVideoProps {
  form: ListingFormApi;
  userId?: string;
  listingSlug?: string;
  onUploadStateChange?: (uploading: boolean) => void;
}

export function StepPhotosVideo({
  form,
  userId,
  onUploadStateChange,
}: StepPhotosVideoProps) {
  const { t } = useHostListingTranslation();
  const { user } = useAuthSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoSectionRef = useRef<HTMLElement>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  const isUploading = uploadingCount > 0;
  const resolvedOwnerId = userId ?? user?.id ?? '';

  const handleFileChange = async (
    e: ChangeEvent<HTMLInputElement>,
    currentImages: ListingImage[],
    setImages: (next: ListingImage[]) => void,
  ) => {
    const selectedFiles = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    setUploadError(null);
    setSelectionNotice(null);

    const remainingSlots = Math.max(
      0,
      MAX_LISTING_PHOTOS - currentImages.length,
    );
    if (remainingSlots <= 0) {
      setSelectionNotice(t('photos.max', { max: MAX_LISTING_PHOTOS }));
      return;
    }

    let filesToProcess = selectedFiles;
    if (selectedFiles.length > remainingSlots) {
      setSelectionNotice(
        currentImages.length === 0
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
    if (imageFiles.length === 0) {
      setUploadError('Please choose image files (JPG, PNG, or WebP).');
      return;
    }

    setUploadingCount(imageFiles.length);
    onUploadStateChange?.(true);

    const uploadedImages: ListingImage[] = [];
    let firstFailure: string | null = null;

    try {
      for (const file of imageFiles) {
        try {
          const dataUrl = await compressListingPhotoToDataUrl(file);
          const uploaded = await uploadListingAsset(
            resolvedOwnerId,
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
            alt: cleanName || t('photos.defaultAlt'),
          });
        } catch (err) {
          firstFailure ??=
            err instanceof Error ? err.message : 'Failed to process image.';
        }
      }

      if (uploadedImages.length > 0) {
        const latest = form.getFieldValue('images');
        const merged = [...latest, ...uploadedImages].slice(
          0,
          MAX_LISTING_PHOTOS,
        );
        setImages(merged);
        clearListingErrors(form, 'images');
      }

      if (firstFailure) {
        setUploadError(firstFailure);
      }
    } finally {
      setUploadingCount(0);
      onUploadStateChange?.(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.photos.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.photos.subtitle')}
        </p>
      </div>

      <form.Field name="images">
        {(field) => {
          const images = field.state.value;
          const error = fieldError(field.state.meta.errors);
          const canAddMore = images.length < MAX_LISTING_PHOTOS;
          const meetsRecommended = images.length >= RECOMMENDED_MIN_PHOTOS;

          const setImages = (next: ListingImage[]) => {
            field.setValue(next, { dontValidate: true });
          };

          const handleRemove = (index: number) => {
            setSelectionNotice(null);
            setImages(images.filter((_, i) => i !== index));
          };

          const handleMakeCover = (index: number) => {
            if (index <= 0 || index >= images.length) return;
            setImages([images[index], ...images.filter((_, i) => i !== index)]);
          };

          return (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                aria-label={t('photos.input')}
                onChange={(e) => void handleFileChange(e, images, setImages)}
                className="hidden"
              />

              {images.length === 0 ? (
                <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border bg-secondary/40 px-4 py-8 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/20 text-brand-foreground">
                    {isUploading ? (
                      <Loader2
                        size={26}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Upload size={26} aria-hidden="true" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-[14px] font-bold text-foreground">
                      {isUploading
                        ? t('photos.uploadingCount', { count: uploadingCount })
                        : t('wizard.photos.uploadTitle')}
                    </p>
                    <p className="text-[12px] text-muted-foreground">
                      {t('wizard.photos.uploadHint', {
                        max: MAX_LISTING_PHOTOS,
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => setModalOpen(true)}
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-brand px-6 text-[14px] font-bold text-brand-foreground shadow-xs transition hover:brightness-[0.98] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
                  >
                    <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                    {t('wizard.photos.addPhotos')}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[14px] font-bold text-foreground">
                      {t('photos.title')}
                    </p>
                    <p
                      className={`inline-flex items-center gap-1 text-[12px] font-semibold ${
                        meetsRecommended
                          ? 'text-success-foreground'
                          : 'text-muted-foreground'
                      }`}
                    >
                      {meetsRecommended && (
                        <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                      )}
                      <span>
                        {images.length}/{MAX_LISTING_PHOTOS}
                      </span>
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    {images.map((photo, idx) => (
                      <div
                        key={`${photo.url.slice(0, 48)}-${idx}`}
                        className="group relative aspect-square overflow-hidden rounded-xl border border-border bg-secondary"
                      >
                        <img
                          src={photo.url}
                          alt={photo.alt}
                          className="h-full w-full object-cover"
                        />

                        <button
                          type="button"
                          onClick={() => handleRemove(idx)}
                          aria-label={t('photos.remove', { number: idx + 1 })}
                          className="absolute top-1.5 right-1.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-background/80 bg-ink/80 text-ink-foreground shadow-xs transition hover:bg-destructive active:scale-95"
                        >
                          <X size={13} strokeWidth={2.5} aria-hidden="true" />
                        </button>

                        {idx === 0 ? (
                          <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-card/95 px-2 py-0.5 text-[10px] font-bold text-foreground shadow-xs">
                            <Star
                              size={9}
                              fill="currentColor"
                              className="text-brand-foreground"
                              aria-hidden="true"
                            />
                            {t('wizard.photos.coverBadge')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleMakeCover(idx)}
                            className="absolute bottom-1.5 left-1.5 cursor-pointer rounded-full bg-ink/80 px-2 py-0.5 text-[10px] font-bold text-ink-foreground backdrop-blur-xs transition hover:bg-ink active:scale-95"
                          >
                            {t('wizard.photos.makeCover')}
                          </button>
                        )}
                      </div>
                    ))}

                    {canAddMore && (
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => setModalOpen(true)}
                        aria-label={t('wizard.photos.addPhotos')}
                        className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl bg-secondary px-2 text-center transition hover:bg-secondary/80 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
                      >
                        {isUploading ? (
                          <Loader2
                            size={18}
                            className="animate-spin text-foreground"
                            aria-hidden="true"
                          />
                        ) : (
                          <Plus
                            size={18}
                            className="text-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-[11px] font-bold text-foreground">
                          {isUploading
                            ? t('photos.uploading')
                            : t('wizard.photos.addPhotos')}
                        </span>
                      </button>
                    )}
                  </div>

                  {!meetsRecommended && (
                    <p className="text-[12px] text-muted-foreground">
                      {t('wizard.photos.recommendedHint')}
                    </p>
                  )}
                </div>
              )}

              {selectionNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-[12px] font-medium text-amber-950"
                >
                  <AlertCircle
                    size={14}
                    className="mt-0.5 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>{selectionNotice}</span>
                </div>
              )}

              {uploadError && (
                <p
                  role="alert"
                  className="text-[12px] font-semibold text-destructive"
                >
                  {hostErrorText(uploadError)}
                </p>
              )}

              {error && (
                <p
                  role="alert"
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}

              {modalOpen && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="wizard-upload-photos-title"
                  className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4"
                >
                  <div className="w-full max-w-[360px] space-y-4 rounded-2xl bg-card p-4 shadow-xl">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setModalOpen(false)}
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
                          {images.length}/{MAX_LISTING_PHOTOS}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!canAddMore || isUploading}
                        onClick={() => fileInputRef.current?.click()}
                        aria-label={t('wizard.photos.chooseFromDevice')}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-foreground transition hover:bg-secondary disabled:pointer-events-none disabled:opacity-45"
                      >
                        <Plus size={18} aria-hidden="true" />
                      </button>
                    </div>

                    <p className="text-center text-[12px] text-muted-foreground">
                      {t('wizard.photos.uploadModalBody')}
                    </p>

                    {images.length > 0 ? (
                      <div className="grid max-h-[280px] grid-cols-2 gap-2 overflow-y-auto">
                        {images.map((photo, idx) => (
                          <div
                            key={`modal-${photo.url.slice(0, 48)}-${idx}`}
                            className="relative aspect-[4/3] overflow-hidden rounded-xl bg-secondary"
                          >
                            <img
                              src={photo.url}
                              alt={photo.alt}
                              className="h-full w-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemove(idx)}
                              aria-label={t('photos.remove', {
                                number: idx + 1,
                              })}
                              className="absolute top-1.5 right-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-ink text-ink-foreground transition hover:bg-destructive"
                            >
                              <X size={13} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                        {canAddMore && (
                          <button
                            type="button"
                            disabled={isUploading}
                            onClick={() => fileInputRef.current?.click()}
                            className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl bg-secondary text-foreground transition hover:bg-secondary/80 disabled:pointer-events-none disabled:opacity-45"
                          >
                            {isUploading ? (
                              <Loader2
                                size={18}
                                className="animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <ImagePlus size={18} aria-hidden="true" />
                            )}
                            <span className="text-[12px] font-bold">
                              {t('wizard.photos.addPhotos')}
                            </span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border bg-secondary/40 px-4 py-8 text-center transition hover:bg-secondary/70 disabled:pointer-events-none disabled:opacity-45"
                      >
                        {isUploading ? (
                          <Loader2
                            size={22}
                            className="animate-spin text-foreground"
                            aria-hidden="true"
                          />
                        ) : (
                          <ImagePlus
                            size={22}
                            className="text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-[13px] font-bold text-foreground">
                          {isUploading
                            ? t('photos.uploadingCount', {
                                count: uploadingCount,
                              })
                            : t('wizard.photos.chooseFromDevice')}
                        </span>
                      </button>
                    )}

                    <div className="flex items-center justify-between gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={isUploading || !canAddMore}
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-card px-4 text-[14px] font-bold text-foreground transition hover:bg-secondary disabled:pointer-events-none disabled:opacity-45"
                      >
                        {t('wizard.photos.chooseFromDevice')}
                      </button>
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => setModalOpen(false)}
                        className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-brand px-6 text-[14px] font-bold text-brand-foreground transition hover:brightness-[0.98] disabled:pointer-events-none disabled:opacity-45"
                      >
                        {t('wizard.photos.closeModal')}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        }}
      </form.Field>

      <div className="border-t border-border pt-4">
        <ListingVideoSection sectionRef={videoSectionRef} form={form} />
      </div>
    </section>
  );
}
