import { useEffect, useRef, useState, type TouchEvent } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Heart,
  Maximize2,
  Play,
  Share2,
  X,
} from 'lucide-react';
import type { ListingImage, ListingVideo } from '../../../shared/types/index';
import { listingVideoPlatformName } from '../../../shared/utils/listingVideo';
import { LISTING_HERO_BOX_CLASS, ListingHeroImage } from './ListingHeroImage';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface PhotoCarouselProps {
  images: ListingImage[];
  title: string;
  isSaved: boolean;
  onBack: () => void;
  onToggleSave: () => void;
  onShare: () => void;
  video?: ListingVideo;
  onPlayVideo?: () => void;
}

export function PhotoCarousel({
  images,
  title,
  isSaved,
  onBack,
  onToggleSave,
  onShare,
  video,
  onPlayVideo,
}: PhotoCarouselProps) {
  const { t } = useListingTranslation();
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const count = images.length;

  const scrollToIndex = (nextIndex: number) => {
    const el = scrollerRef.current;
    if (!el || count === 0) return;
    const clamped = Math.max(0, Math.min(count - 1, nextIndex));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' });
    setActiveIndex(clamped);
  };

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || el.clientWidth === 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    if (idx !== activeIndex && idx >= 0 && idx < count) {
      setActiveIndex(idx);
    }
  };

  const openLightbox = (index: number) => {
    if (count === 0) return;
    setLightboxIndex(Math.max(0, Math.min(count - 1, index)));
    setLightboxOpen(true);
  };

  const stepLightbox = (delta: number) => {
    setLightboxIndex((prev) => Math.max(0, Math.min(count - 1, prev + delta)));
  };

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => Math.min(count - 1, prev + 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, count]);

  const handleLightboxTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleLightboxTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (typeof endX !== 'number') return;
    const deltaX = endX - startX;
    if (deltaX > 40) {
      stepLightbox(-1);
    } else if (deltaX < -40) {
      stepLightbox(1);
    }
  };

  const lightboxImage = images[lightboxIndex] ?? images[0];

  return (
    <>
      <div className={LISTING_HERO_BOX_CLASS}>
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto scroll-smooth"
          aria-label={t('photos.gallery', { title })}
        >
          {images.map((img, i) => (
            <div
              key={`${img.url}-${i}`}
              className="relative h-full w-full shrink-0 snap-start"
            >
              <button
                type="button"
                onClick={() => openLightbox(i)}
                aria-label={t('photos.viewUncropped', {
                  number: i + 1,
                  total: count,
                })}
                className="block h-full w-full cursor-zoom-in text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {i === 0 ? (
                  <ListingHeroImage image={img} />
                ) : (
                  <img
                    src={img.url}
                    alt={img.alt}
                    className="h-full w-full object-cover"
                    loading="lazy"
                    width={1200}
                    height={1500}
                  />
                )}
              </button>
              <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/45 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/50 to-transparent" />
            </div>
          ))}
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-4">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('goBack')}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-ink/55 text-white backdrop-blur-md transition hover:bg-ink/75 active:scale-95"
          >
            <ArrowLeft size={19} />
          </button>

          {count > 0 && (
            <div className="rounded-full bg-ink/60 px-3 py-1 text-xs font-semibold tracking-wide text-white backdrop-blur-md">
              {activeIndex + 1} / {count}
            </div>
          )}

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleSave}
              aria-label={t(isSaved ? 'photos.removeSaved' : 'photos.save')}
              aria-pressed={isSaved}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-ink/55 text-white backdrop-blur-md transition hover:bg-ink/75 active:scale-95"
            >
              <Heart
                size={18}
                className={
                  isSaved
                    ? 'scale-105 fill-brand text-brand transition-transform'
                    : 'text-white'
                }
              />
            </button>
            <button
              type="button"
              onClick={onShare}
              aria-label={t('photos.share')}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-ink/55 text-white backdrop-blur-md transition hover:bg-ink/75 active:scale-95"
            >
              <Share2 size={18} />
            </button>
          </div>
        </div>

        {video && onPlayVideo && (
          // Outside the scroller, so it sits over every photo and a swipe beside it still moves the carousel
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <button
              type="button"
              onClick={onPlayVideo}
              aria-label={t('photos.watch', {
                platform: listingVideoPlatformName(video.platform),
              })}
              className="pointer-events-auto flex h-[72px] w-[72px] items-center justify-center rounded-full bg-ink/70 text-white backdrop-blur-md transition hover:bg-ink/85 active:scale-95"
            >
              <Play size={30} className="ml-1 fill-white" aria-hidden="true" />
            </button>
          </div>
        )}

        {count > 0 && (
          <button
            type="button"
            onClick={() => openLightbox(activeIndex)}
            aria-label={t('photos.openViewer')}
            className="absolute bottom-7 right-3.5 z-10 inline-flex items-center gap-1 rounded-full bg-ink/60 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md transition hover:bg-ink/80 active:scale-95"
          >
            <Maximize2 size={12} aria-hidden="true" />
            <span>{t('photos.zoom')}</span>
          </button>
        )}

        {count > 1 && activeIndex > 0 && (
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex - 1)}
            aria-label={t('photos.previous')}
            className="absolute left-3 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-ink/45 text-white backdrop-blur-sm transition hover:bg-ink/70 active:scale-95"
          >
            <ChevronLeft size={18} />
          </button>
        )}
        {count > 1 && activeIndex < count - 1 && (
          <button
            type="button"
            onClick={() => scrollToIndex(activeIndex + 1)}
            aria-label={t('photos.next')}
            className="absolute right-3 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-ink/45 text-white backdrop-blur-sm transition hover:bg-ink/70 active:scale-95"
          >
            <ChevronRight size={18} />
          </button>
        )}

        {count > 1 && (
          <div
            className="absolute inset-x-0 bottom-7 z-10 flex items-center justify-center"
            role="tablist"
            aria-label={t('photos.slides')}
          >
            {images.map((_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === activeIndex}
                aria-label={t('photos.viewNumber', { number: i + 1 })}
                onClick={() => scrollToIndex(i)}
                className="group flex h-6 min-w-6 items-center justify-center"
              >
                <span
                  className={`h-1.5 rounded-full transition-all ${
                    i === activeIndex
                      ? 'w-5 bg-white'
                      : 'w-1.5 bg-white/55 group-hover:bg-white/80'
                  }`}
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {lightboxOpen && lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('photos.viewer', { title })}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
        >
          <div className="flex shrink-0 items-center justify-between px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide">
              {lightboxIndex + 1} / {count}
            </span>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label={t('photos.closeViewer')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white transition hover:bg-white/25 active:scale-95"
            >
              <X size={20} />
            </button>
          </div>

          <div
            onTouchStart={handleLightboxTouchStart}
            onTouchEnd={handleLightboxTouchEnd}
            className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-4"
          >
            <img
              src={lightboxImage.url}
              alt={lightboxImage.alt}
              className="max-h-full max-w-full select-none object-contain"
            />

            {count > 1 && lightboxIndex > 0 && (
              <button
                type="button"
                onClick={() => stepLightbox(-1)}
                aria-label={t('photos.previousInViewer')}
                className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80 active:scale-95"
              >
                <ChevronLeft size={22} />
              </button>
            )}
            {count > 1 && lightboxIndex < count - 1 && (
              <button
                type="button"
                onClick={() => stepLightbox(1)}
                aria-label={t('photos.nextInViewer')}
                className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-black/80 active:scale-95"
              >
                <ChevronRight size={22} />
              </button>
            )}
          </div>

          {lightboxImage.caption && (
            <p className="shrink-0 px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center text-[13px] leading-relaxed text-white/85">
              {lightboxImage.caption}
            </p>
          )}
        </div>
      )}
    </>
  );
}
