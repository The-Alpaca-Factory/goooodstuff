import { ArrowLeft, X } from 'lucide-react';
import type { ListingVideo } from '../../../shared/types';
import { ListingVideoPlayer } from './ListingVideoPlayer';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface ListingVideoHeroProps {
  video: ListingVideo;
  onBack: () => void;
  onClose: () => void;
}

export function ListingVideoHero({
  video,
  onBack,
  onClose,
}: ListingVideoHeroProps) {
  const { t } = useListingTranslation();
  return (
    <div className="relative aspect-[9/16] max-h-[calc(100dvh-96px)] w-full shrink-0 overflow-hidden bg-black">
      <ListingVideoPlayer video={video} />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={t('goBack')}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-ink/55 text-white backdrop-blur-md transition hover:bg-ink/75 active:scale-95"
        >
          <ArrowLeft size={19} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('closeVideo')}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-ink/55 text-white backdrop-blur-md transition hover:bg-ink/75 active:scale-95"
        >
          <X size={19} />
        </button>
      </div>
    </div>
  );
}
