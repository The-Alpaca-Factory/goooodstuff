import { Link } from 'react-router-dom';
import { useListingTranslation } from '../../i18n/useListingTranslation';

// In place of the booking bar: a Host cannot book their own Listing
export function OwnListingBar({ slug }: { slug: string }) {
  const { t } = useListingTranslation();
  return (
    <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
      <div className="flex items-center gap-4">
        <p className="text-sm font-semibold text-foreground">
          {t('ownBar.title')}
        </p>
        <Link
          to={`/host/${slug}/edit`}
          className="gs-btn flex-1 bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
        >
          {t('ownBar.manage')}
        </Link>
      </div>
    </div>
  );
}
