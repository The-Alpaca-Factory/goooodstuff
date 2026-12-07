import { Link } from 'react-router-dom';
import { formatPrice } from '../../data/listings';
import {
  createListingNavState,
  type ListingOrigin,
} from '../../utils/navigation';

interface ListingBookBarProps {
  price: number;
  bookPath: string;
  origin: ListingOrigin;
}

export function ListingBookBar({
  price,
  bookPath,
  origin,
}: ListingBookBarProps) {
  return (
    <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
      <div className="flex items-center gap-4">
        <div className="shrink-0">
          <p className="text-[20px] font-bold leading-tight text-foreground">
            {formatPrice(price)}
          </p>
          <p className="text-xs font-medium text-muted-foreground">
            per person
          </p>
        </div>
        <Link
          to={bookPath}
          state={createListingNavState(origin)}
          className="gs-btn flex-1 bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
        >
          BOOK NOW
        </Link>
      </div>
    </div>
  );
}
