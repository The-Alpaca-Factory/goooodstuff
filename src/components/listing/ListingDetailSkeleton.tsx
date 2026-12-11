import { useParams } from 'react-router-dom';
import { readInjectedListingHero } from '../../services/listingHero';
import { ListingHeroPlaceholder } from './ListingHeroImage';

export function ListingDetailSkeleton() {
  const { slug } = useParams<{ slug: string }>();
  const hero = readInjectedListingHero(slug);
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      {hero ? (
        <ListingHeroPlaceholder image={hero} />
      ) : (
        <div className="aspect-[4/3] w-full animate-pulse bg-border/60" />
      )}
      <div className="space-y-4 px-5 py-6">
        <div className="h-8 w-3/4 animate-pulse rounded-xl bg-border/60" />
        <div className="h-4 w-1/2 animate-pulse rounded-lg bg-border/50" />
        <div className="grid grid-cols-3 gap-2.5 pt-2">
          <div className="h-20 animate-pulse rounded-2xl bg-secondary" />
          <div className="h-20 animate-pulse rounded-2xl bg-secondary" />
          <div className="h-20 animate-pulse rounded-2xl bg-secondary" />
        </div>
      </div>
    </div>
  );
}
