import type { ListingVideo } from '../../../shared/types';
import {
  listingVideoEmbedUrl,
  listingVideoPlatformName,
} from '../../../shared/utils/listingVideo';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface ListingVideoPlayerProps {
  video: ListingVideo;
  className?: string;
}

// Mounted only after a tap: TikTok and Instagram load nothing, and set no cookies, before that
export function ListingVideoPlayer({
  video,
  className = '',
}: ListingVideoPlayerProps) {
  const { t } = useListingTranslation();
  return (
    <iframe
      key={`${video.platform}:${video.id}`}
      src={listingVideoEmbedUrl(video)}
      title={t('videoTitle', {
        platform: listingVideoPlatformName(video.platform),
      })}
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      referrerPolicy="strict-origin-when-cross-origin"
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation"
      className={`block h-full w-full border-0 bg-black ${className}`}
    />
  );
}
