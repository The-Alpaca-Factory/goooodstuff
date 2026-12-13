import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Check, ImagePlus, Images, Link2, Star, Upload, X } from 'lucide-react';
import { PRESET_COVER_PHOTOS } from '../../data/listings';
import { isSupabaseConfigured } from '../../lib/supabase';
import { uploadListingAsset } from '../../services/hostListingsService';
import type { ListingImage } from '../../types';
import { isSafeListingImageUrl } from '../../utils/url';

type PickerTab = 'preset' | 'url' | 'upload';

const MAX_PHOTOS = 3;
const MAX_UPLOAD_DIMENSION = 800;
const UPLOAD_JPEG_QUALITY = 0.78;

interface CoverPhotoPickerProps {
  images: ListingImage[];
  onChange: (images: ListingImage[]) => void;
  error?: string;
}

export function compressImageToDataUrl(file: File): Promise<string> {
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
      img.onerror = () => reject(new Error('File is not a supported image.'));
      img.onload = () => {
        const { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) {
          reject(new Error('Could not read image dimensions.'));
          return;
        }

        const scale = Math.min(1, MAX_UPLOAD_DIMENSION / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas compression is unavailable.'));
          return;
        }

        // Canvas 2D cannot read CSS variables
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        try {
          const dataUrl = canvas.toDataURL('image/jpeg', UPLOAD_JPEG_QUALITY);
          resolve(dataUrl);
        } catch {
          reject(new Error('Could not compress this image.'));
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function CoverPhotoPicker({
  images,
  onChange,
  error,
}: CoverPhotoPickerProps) {
  const [activeTab, setActiveTab] = useState<PickerTab>('preset');
  const [urlInput, setUrlInput] = useState('');
  const [captionInput, setCaptionInput] = useState('');
  const [urlStatus, setUrlStatus] = useState<
    'idle' | 'loading' | 'valid' | 'error'
  >('idle');
  const [urlFeedback, setUrlFeedback] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const presetPhotos = useMemo(() => {
    return PRESET_COVER_PHOTOS.map((img) => ({
      ...img,
      groupLabel: img.category,
    }));
  }, []);

  const canAddMore = images.length < MAX_PHOTOS;
  const trimmedUrl = urlInput.trim();
  const isUrlSyntaxValid = isSafeListingImageUrl(trimmedUrl);

  const handleTogglePreset = (photo: ListingImage) => {
    const existingIndex = images.findIndex((img) => img.url === photo.url);
    if (existingIndex >= 0) {
      onChange(images.filter((_, i) => i !== existingIndex));
      return;
    }
    if (!canAddMore) return;
    onChange([
      ...images,
      {
        url: photo.url,
        alt: photo.alt,
        caption: photo.caption,
      },
    ]);
  };

  const handleRemove = (index: number) => {
    onChange(images.filter((_, i) => i !== index));
  };

  const handleMakeCover = (index: number) => {
    if (index <= 0 || index >= images.length) return;
    const chosen = images[index];
    const rest = images.filter((_, i) => i !== index);
    onChange([chosen, ...rest]);
  };

  const handleUrlChange = (value: string) => {
    setUrlInput(value);
    setUrlFeedback(null);
    const clean = value.trim();
    if (!clean) {
      setUrlStatus('idle');
      return;
    }
    if (isSafeListingImageUrl(clean)) {
      setUrlStatus('loading');
    } else {
      setUrlStatus('error');
    }
  };

  const handleAddUrlPhoto = () => {
    if (!canAddMore) {
      setUrlFeedback(`Maximum ${MAX_PHOTOS} photos reached. Remove one first.`);
      return;
    }
    if (!isUrlSyntaxValid) {
      setUrlFeedback('Please paste a valid https:// image URL.');
      return;
    }
    if (urlStatus === 'error') {
      setUrlFeedback(
        'Image preview failed to load. Check the URL and try again.',
      );
      return;
    }
    if (images.some((img) => img.url === trimmedUrl)) {
      setUrlFeedback('This photo is already added.');
      return;
    }

    onChange([
      ...images,
      {
        url: trimmedUrl,
        alt: captionInput.trim() || 'Workshop cover photo',
        caption: captionInput.trim() || undefined,
      },
    ]);
    setUrlInput('');
    setCaptionInput('');
    setUrlStatus('idle');
    setUrlFeedback(null);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    if (!canAddMore) {
      setUploadError(`Maximum ${MAX_PHOTOS} photos reached. Remove one first.`);
      return;
    }
    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose an image file (JPG, PNG, or WebP).');
      return;
    }

    setIsUploading(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      let finalUrl = dataUrl;
      if (isSupabaseConfigured) {
        const uploaded = await uploadListingAsset(
          'listing-covers',
          dataUrl,
          file.name,
        );
        if (uploaded.error || !uploaded.url) {
          setUploadError(
            uploaded.error || 'Failed to upload cover photo to storage.',
          );
          return;
        }
        finalUrl = uploaded.url;
      }
      const cleanName = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+/g, ' ');
      onChange([
        ...images,
        {
          url: finalUrl,
          alt: cleanName || 'Uploaded workshop photo',
        },
      ]);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Failed to process image.',
      );
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-3 gap-2.5">
        {Array.from({ length: MAX_PHOTOS }).map((_, idx) => {
          const photo = images[idx];
          if (!photo) {
            return (
              <div
                key={`empty-slot-${idx}`}
                className="flex aspect-square flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-secondary/50 px-2 text-center"
              >
                <ImagePlus size={18} className="text-muted-foreground/60" />
                <span className="mt-1 text-[10px] font-semibold text-muted-foreground/75">
                  {idx === 0 ? 'Cover *' : `Photo ${idx + 1}`}
                </span>
              </div>
            );
          }

          return (
            <div
              key={`${photo.url.slice(0, 48)}-${idx}`}
              className="group relative aspect-square overflow-hidden rounded-2xl border border-border bg-secondary"
            >
              <img
                src={photo.url}
                alt={photo.alt}
                className="h-full w-full object-cover"
              />

              <button
                type="button"
                onClick={() => handleRemove(idx)}
                aria-label={`Remove photo ${idx + 1}`}
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-white shadow-xs transition hover:bg-destructive active:scale-95"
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
                  onClick={() => handleMakeCover(idx)}
                  className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/80 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs transition hover:bg-ink active:scale-95"
                >
                  Make cover
                </button>
              )}
            </div>
          );
        })}
      </div>

      {error && (
        <p className="text-[12px] font-semibold text-destructive">{error}</p>
      )}

      <div className="rounded-3xl border border-border bg-secondary/45 p-3">
        <div
          className="grid grid-cols-3 rounded-full border border-border bg-white p-1"
          role="tablist"
          aria-label="Cover photo source"
        >
          {(
            [
              { id: 'preset', label: 'Preset Gallery', icon: Images },
              { id: 'url', label: 'Paste URL', icon: Link2 },
              { id: 'upload', label: 'Upload File', icon: Upload },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`flex items-center justify-center gap-1 rounded-full border px-2 py-2 text-[11px] font-bold transition ${
                  active
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon size={13} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'preset' && (
          <div className="mt-3">
            <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-muted-foreground">
              <span>Tap to select up to {MAX_PHOTOS} Bangkok photos</span>
              <span className="font-bold text-foreground">
                {images.length}/{MAX_PHOTOS}
              </span>
            </div>
            <div className="grid max-h-[216px] grid-cols-3 gap-2 overflow-y-auto pr-0.5">
              {presetPhotos.map((photo) => {
                const selectedIdx = images.findIndex(
                  (i) => i.url === photo.url,
                );
                const isSelected = selectedIdx >= 0;
                const disabled = !isSelected && !canAddMore;

                return (
                  <button
                    key={photo.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleTogglePreset(photo)}
                    aria-pressed={isSelected}
                    aria-label={`${isSelected ? 'Deselect' : 'Select'} ${photo.alt}`}
                    className={`relative aspect-[4/3] overflow-hidden rounded-xl border transition active:scale-95 ${
                      isSelected
                        ? 'border-[var(--ink)] ring-2 ring-[var(--ink)]'
                        : 'border-border bg-white hover:border-[var(--ink)]/40'
                    } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
                  >
                    <img
                      src={photo.url}
                      alt={photo.alt}
                      loading="lazy"
                      width={1200}
                      height={900}
                      className="h-full w-full object-cover"
                    />
                    {isSelected && (
                      <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ink)] text-[10px] font-extrabold text-[var(--brand)] shadow-sm">
                        <Check size={12} strokeWidth={3} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'url' && (
          <div className="mt-3 space-y-2.5">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => handleUrlChange(e.target.value)}
              placeholder="https://images.unsplash.com/..."
              aria-label="Image URL"
              className="w-full rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13px] font-medium text-foreground placeholder:text-muted-foreground/65 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
            />
            <input
              type="text"
              value={captionInput}
              onChange={(e) => setCaptionInput(e.target.value)}
              placeholder="Short caption (optional)"
              aria-label="Photo caption"
              className="w-full rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13px] text-foreground placeholder:text-muted-foreground/65 focus:border-ink focus:outline-none disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
            />

            {trimmedUrl && isUrlSyntaxValid && (
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <div className="relative h-28 w-full bg-secondary">
                  <img
                    src={trimmedUrl}
                    alt="URL preview"
                    onLoad={() => setUrlStatus('valid')}
                    onError={() => setUrlStatus('error')}
                    className={`h-full w-full object-cover transition-opacity ${
                      urlStatus === 'valid' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                  {urlStatus === 'loading' && (
                    <div className="absolute inset-0 flex items-center justify-center text-[12px] font-medium text-muted-foreground">
                      Loading preview...
                    </div>
                  )}
                  {urlStatus === 'error' && (
                    <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-[12px] font-semibold text-destructive">
                      Could not load image from this URL
                    </div>
                  )}
                </div>
              </div>
            )}

            {urlFeedback && (
              <p className="text-[12px] font-semibold text-destructive">
                {urlFeedback}
              </p>
            )}

            <button
              type="button"
              disabled={!canAddMore || !trimmedUrl || urlStatus === 'error'}
              onClick={handleAddUrlPhoto}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-ink py-2.5 text-[12px] font-bold uppercase tracking-wider text-ink-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-40"
            >
              <ImagePlus size={14} />
              <span>Add Photo</span>
            </button>
          </div>
        )}

        {activeTab === 'upload' && (
          <div className="mt-3 space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={!canAddMore || isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-card px-4 py-6 text-center transition hover:border-ink/40 hover:bg-secondary/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand/20 text-brand-foreground">
                <Upload size={20} />
              </div>
              <p className="mt-2.5 text-[13px] font-bold text-foreground">
                {isUploading
                  ? isSupabaseConfigured
                    ? 'Uploading photo...'
                    : 'Optimizing photo...'
                  : canAddMore
                    ? 'Tap to choose a photo from device'
                    : `Maximum ${MAX_PHOTOS} photos added`}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Auto-resized to 800px JPEG for fast mobile loading
              </p>
            </button>

            {uploadError && (
              <p className="text-[12px] font-semibold text-destructive">
                {uploadError}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
