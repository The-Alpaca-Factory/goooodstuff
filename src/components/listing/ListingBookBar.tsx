import { useLanguage } from '../../i18n/useLanguage';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import {
  formatListingPriceLabel,
  getListingPriceSubtext,
} from '../../../shared/utils/format';
import { beginSignIn } from '../../checkout/checkout';
import {
  createListingNavState,
  withOriginParam,
  type ListingOrigin,
} from '../../../shared/utils/navigation';
import type { Listing } from '../../../shared/types';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface ListingBookBarProps {
  price: number;
  pricingOptions?: Listing['pricingOptions'];
  bookPath: string;
  origin: ListingOrigin;
  requiresSignIn?: boolean;
  noDates?: boolean;
}

export function ListingBookBar({
  price,
  pricingOptions,
  bookPath,
  origin,
  requiresSignIn = false,
  noDates = false,
}: ListingBookBarProps) {
  const { t } = useListingTranslation();
  const language = useLanguage();
  const signIn = beginSignIn(withOriginParam(bookPath, origin));
  const targetUrl = requiresSignIn ? signIn.to : bookPath;
  const linkState = requiresSignIn
    ? signIn.state
    : createListingNavState(origin);
  const priceLabel = formatListingPriceLabel(
    { price, pricingOptions },
    language,
  );
  const priceSubtext = getListingPriceSubtext({ pricingOptions }, language);

  return (
    <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
      <div className="flex items-center gap-4">
        <div className="shrink-0">
          <p className="text-[20px] font-bold leading-tight text-foreground">
            {priceLabel}
          </p>
          <p className="text-xs font-medium text-muted-foreground">
            {priceSubtext}
          </p>
        </div>
        {noDates ? (
          <p className="flex-1 rounded-2xl bg-secondary px-4 py-3.5 text-center text-sm font-bold text-foreground">
            {t('bookBar.noDates')}
          </p>
        ) : (
          <Link
            to={targetUrl}
            state={linkState}
            className="gs-btn flex-1 bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
          >
            {requiresSignIn ? (
              <>
                <Lock size={15} strokeWidth={2.3} aria-hidden="true" />
                <span>{t('bookBar.signInToBook')}</span>
              </>
            ) : (
              t('bookBar.bookNow')
            )}
          </Link>
        )}
      </div>
    </div>
  );
}
