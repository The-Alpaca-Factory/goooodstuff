import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Heart,
  Play,
  Share2,
} from 'lucide-react';
import type { ListingImage, ListingVideo } from '../../types/index';
import { listingVideoPlatformName } from '../../utils/listingVideo';
import { LISTING_HERO_BOX_CLASS, ListingHeroImage } from './ListingHeroImage';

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
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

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

  return (
    <div className={LISTING_HERO_BOX_CLASS}>
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto scroll-smooth"
        aria-label={`${title} photo gallery`}
      >
        {images.map((img, i) => (
          <div
            key={img.url}
            className="relative h-full w-full shrink-0 snap-start"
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
                height={900}
              />
            )}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/45 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/50 to-transparent" />
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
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
            aria-label={isSaved ? 'Remove from saved' : 'Save activity'}
            aria-pressed={isSaved}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-ink/55 text-white backdrop-blur-md transition hover:bg-ink/75 active:scale-95"
          >
            <Heart
              size={18}
              className={
                isSaved
                  ? 'fill-brand text-brand transition-transform scale-105'
                  : 'text-white'
              }
            />
          </button>
          <button
            type="button"
            onClick={onShare}
            aria-label="Share activity"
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
            aria-label={`Watch on ${listingVideoPlatformName(video.platform)}`}
            className="pointer-events-auto flex h-[72px] w-[72px] items-center justify-center rounded-full bg-ink/70 text-white backdrop-blur-md transition hover:bg-ink/85 active:scale-95"
          >
            <Play size={30} className="ml-1 fill-white" aria-hidden="true" />
          </button>
        </div>
      )}

      {count > 1 && activeIndex > 0 && (
        <button
          type="button"
          onClick={() => scrollToIndex(activeIndex - 1)}
          aria-label="Previous photo"
          className="absolute left-3 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-ink/45 text-white backdrop-blur-sm transition hover:bg-ink/70 active:scale-95"
        >
          <ChevronLeft size={18} />
        </button>
      )}
      {count > 1 && activeIndex < count - 1 && (
        <button
          type="button"
          onClick={() => scrollToIndex(activeIndex + 1)}
          aria-label="Next photo"
          className="absolute right-3 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-ink/45 text-white backdrop-blur-sm transition hover:bg-ink/70 active:scale-95"
        >
          <ChevronRight size={18} />
        </button>
      )}

      {count > 1 && (
        <div
          className="absolute inset-x-0 bottom-7 z-10 flex items-center justify-center"
          role="tablist"
          aria-label="Photo slides"
        >
          {images.map((_, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === activeIndex}
              aria-label={`View photo ${i + 1}`}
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
  );
}
