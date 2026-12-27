import {
  LISTING_HERO_SIZES,
  getActivityImageSrcSet,
} from '../../../shared/utils/responsiveImage';
import type { ListingImage } from '../../../shared/types/index';

export const LISTING_HERO_BOX_CLASS =
  'relative aspect-[4/5] w-full shrink-0 overflow-hidden bg-ink';

// worker/listing.ts writes a copy of this box and image into the HTML; tests/unit/worker/listing.test.ts keeps them equal.
export function ListingHeroImage({ image }: { image: ListingImage }) {
  const srcSet = getActivityImageSrcSet(image.url);
  return (
    <img
      src={image.url}
      srcSet={srcSet}
      sizes={srcSet ? LISTING_HERO_SIZES : undefined}
      fetchPriority="high"
      alt={image.alt}
      className="h-full w-full object-cover"
      loading="eager"
      width={1200}
      height={1500}
    />
  );
}

export function ListingHeroPlaceholder({ image }: { image: ListingImage }) {
  return (
    <div className={LISTING_HERO_BOX_CLASS}>
      <ListingHeroImage image={image} />
    </div>
  );
}
