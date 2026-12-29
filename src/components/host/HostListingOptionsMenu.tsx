import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createListingNavState } from '../../../shared/utils/navigation';
import type { Listing } from '../../../shared/types';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';

interface HostListingOptionsMenuProps {
  listing: Listing;
  isDraft: boolean;
  isBusy: boolean;
  isDuplicating?: boolean;
  onDuplicate: (listing: Listing) => void;
  onDelete: (listing: Listing) => void;
  onShare?: (listing: Listing) => void;
}

const MENU_ITEM_CLASS =
  'flex w-full items-center px-4 py-2.5 text-left text-[14px] font-medium text-foreground transition hover:bg-secondary disabled:opacity-50';

export function HostListingOptionsMenu({
  listing,
  isDraft,
  isBusy,
  isDuplicating = false,
  onDuplicate,
  onDelete,
  onShare,
}: HostListingOptionsMenuProps) {
  const { t } = useHostDashboardTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('card.moreOptions')}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-7 w-7 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-20 mt-1.5 min-w-[176px] overflow-hidden rounded-2xl border border-border bg-card py-1.5 shadow-lg"
        >
          {isDraft ? (
            <>
              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => {
                  setOpen(false);
                  onDuplicate(listing);
                }}
                aria-label={t('card.duplicateNamed', { title: listing.title })}
                className={MENU_ITEM_CLASS}
              >
                {isDuplicating
                  ? t('card.duplicating')
                  : t('card.menu.duplicate')}
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => {
                  setOpen(false);
                  onDelete(listing);
                }}
                aria-label={t('card.deleteNamed', { title: listing.title })}
                className={`${MENU_ITEM_CLASS} hover:bg-destructive/10 hover:text-destructive`}
              >
                {t('card.menu.delete')}
              </button>
            </>
          ) : (
            <>
              <Link
                role="menuitem"
                to={`/listings/${listing.slug}`}
                state={createListingNavState('/host')}
                onClick={() => setOpen(false)}
                className={MENU_ITEM_CLASS}
              >
                {t('card.menu.viewWorkshop')}
              </Link>

              <Link
                role="menuitem"
                to={`/host/${listing.slug}/guests`}
                onClick={() => setOpen(false)}
                className={MENU_ITEM_CLASS}
              >
                {t('card.menu.viewGuests')}
              </Link>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  // Flow wired in a follow-up
                  setOpen(false);
                }}
                className={MENU_ITEM_CLASS}
              >
                {t('card.menu.viewPayment')}
              </button>

              {onShare && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onShare(listing);
                  }}
                  aria-label={t('card.shareScheduleNamed', {
                    title: listing.title,
                  })}
                  className={MENU_ITEM_CLASS}
                >
                  {t('card.menu.share')}
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                disabled={isBusy}
                onClick={() => {
                  setOpen(false);
                  onDuplicate(listing);
                }}
                aria-label={t('card.duplicateNamed', { title: listing.title })}
                className={MENU_ITEM_CLASS}
              >
                {isDuplicating
                  ? t('card.duplicating')
                  : t('card.menu.duplicate')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
