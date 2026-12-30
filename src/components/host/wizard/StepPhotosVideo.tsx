import { useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, Check, Loader2, Plus, X } from 'lucide-react';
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

const MIN_REQUIRED_PHOTOS = 3;
const EXAMPLE_POTTERY_URL = `${import.meta.env.BASE_URL}images/wizard/example-finished-pottery.png`;
const EXAMPLE_CLAY_URL = `${import.meta.env.BASE_URL}images/wizard/example-hands-shaping-clay.png`;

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

  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);

  const isUploading = uploadingCount > 0;
  const resolvedOwnerId = userId ?? user?.id ?? '';

  const openFilePicker = () => {
    if (isUploading) return;
    fileInputRef.current?.click();
  };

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
    <section className="space-y-6">
      <form.Field name="images">
        {(field) => {
          const images = field.state.value;
          const error = fieldError(field.state.meta.errors);
          const canAddMore = images.length < MAX_LISTING_PHOTOS;
          const meetsMinimum = images.length >= MIN_REQUIRED_PHOTOS;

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
            <div className="space-y-6">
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
                <div className="space-y-6 pt-2">
                  <div className="space-y-2 px-3 text-center">
                    <h2 className="gs-title text-[24px] leading-[29px] tracking-[-0.28px] text-foreground">
                      {t('wizard.photos.title')}
                    </h2>
                    <p className="text-[14px] leading-[21px] text-muted-foreground">
                      {t('wizard.photos.subtitle')}
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-4">
                    <div
                      className="relative h-[198px] w-[276px] shrink-0"
                      aria-hidden="true"
                    >
                      <div className="absolute top-[34px] left-[106px] flex h-[158px] w-[150px] items-center justify-center">
                        <div className="h-[145px] w-[136px] flex-none rotate-6 overflow-hidden rounded-[12px] shadow-xs">
                          <img
                            src={EXAMPLE_POTTERY_URL}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        </div>
                      </div>
                      <div className="absolute top-[8px] left-[9px] flex h-[177px] w-[172px] items-center justify-center">
                        <div className="h-[158px] w-[151px] flex-none -rotate-8 overflow-hidden rounded-[12px] shadow-sm">
                          <img
                            src={EXAMPLE_CLAY_URL}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={openFilePicker}
                      className="inline-flex h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[20px] bg-brand px-4 text-[12px] font-bold tracking-[0.08em] text-brand-foreground uppercase transition hover:brightness-[0.98] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
                    >
                      {isUploading && (
                        <Loader2
                          size={15}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                      )}
                      {isUploading
                        ? t('photos.uploadingCount', { count: uploadingCount })
                        : t('wizard.photos.addPhotos')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-1 rounded-[8px] bg-slate-50 p-3">
                    <h2 className="gs-title text-[24px] leading-none text-foreground">
                      {t('wizard.photos.title')}
                    </h2>
                    <p className="text-[12px] leading-normal text-muted-foreground">
                      {t('wizard.photos.subtitle')}
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[14px] font-medium leading-[18px] text-foreground">
                        {t('wizard.photos.yourPhotos')}
                      </p>
                      <p
                        className={`inline-flex items-center gap-1 text-[13px] font-semibold leading-[16px] tracking-[0.1px] ${
                          meetsMinimum
                            ? 'text-success-foreground'
                            : 'text-muted-foreground'
                        }`}
                      >
                        {meetsMinimum && (
                          <Check
                            size={14}
                            strokeWidth={2.5}
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {images.length}/{MAX_LISTING_PHOTOS}
                        </span>
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      {images.map((photo, idx) => (
                        <div
                          key={`${photo.url.slice(0, 48)}-${idx}`}
                          className="relative h-[108px] overflow-hidden rounded-[12px] bg-secondary"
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
                            className="absolute top-1.5 right-1.5 flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full border border-white/90 bg-foreground/80 text-white transition hover:bg-destructive active:scale-95"
                          >
                            <X size={14} strokeWidth={2.5} aria-hidden="true" />
                          </button>

                          {idx === 0 ? (
                            <span className="absolute bottom-1.5 left-1.5 inline-flex items-center rounded-full bg-background px-2 py-1 text-[12px] font-bold leading-none text-foreground shadow-xs">
                              {t('wizard.photos.coverBadge')}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleMakeCover(idx)}
                              className="absolute bottom-1.5 left-1.5 cursor-pointer rounded-full bg-ink/70 px-2 py-1 text-[12px] font-bold leading-none text-ink-foreground backdrop-blur-xs transition hover:bg-ink active:scale-95"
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
                          onClick={openFilePicker}
                          aria-label={t('wizard.photos.addPhotos')}
                          className="flex h-[108px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[12px] bg-slate-100 px-2 text-center transition hover:bg-slate-200/70 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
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
                          <span className="text-[12px] font-bold leading-none text-foreground">
                            {isUploading
                              ? t('photos.uploading')
                              : t('wizard.photos.addPhotos')}
                          </span>
                        </button>
                      )}
                    </div>

                    {!meetsMinimum && (
                      <p className="text-[12px] text-muted-foreground">
                        {t('wizard.photos.minPhotosHint')}
                      </p>
                    )}
                  </div>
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
                  data-field-error
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          );
        }}
      </form.Field>

      <div className="space-y-4">
        <div className="h-px w-full bg-border" />
        <ListingVideoSection
          sectionRef={videoSectionRef}
          form={form}
          variant="wizard"
        />
      </div>
    </section>
  );
}
