import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { formatPrice } from '../../utils/format';
import { beginSignIn } from '../../checkout/checkout';
import {
  createListingNavState,
  type ListingOrigin,
} from '../../utils/navigation';

interface ListingBookBarProps {
  price: number;
  bookPath: string;
  origin: ListingOrigin;
  requiresSignIn?: boolean;
}

export function ListingBookBar({
  price,
  bookPath,
  origin,
  requiresSignIn = false,
}: ListingBookBarProps) {
  const signIn = beginSignIn(bookPath);
  const targetUrl = requiresSignIn ? signIn.to : bookPath;
  const linkState = requiresSignIn
    ? signIn.state
    : createListingNavState(origin);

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
          to={targetUrl}
          state={linkState}
          className="gs-btn flex-1 bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
        >
          {requiresSignIn ? (
            <>
              <Lock size={15} strokeWidth={2.3} aria-hidden="true" />
              <span>SIGN IN TO BOOK</span>
            </>
          ) : (
            'BOOK NOW'
          )}
        </Link>
      </div>
    </div>
  );
}
