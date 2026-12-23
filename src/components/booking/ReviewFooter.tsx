import { Loader2 } from 'lucide-react';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface ReviewFooterProps {
  submitting: boolean;
  requiresSignIn: boolean;
  isSessionSoldOut: boolean;
  noPackageSelected?: boolean;
  isFreeListing: boolean;
  onPrimaryAction: () => void;
}

export function ReviewFooter({
  submitting,
  requiresSignIn,
  isSessionSoldOut,
  noPackageSelected = false,
  isFreeListing,
  onPrimaryAction,
}: ReviewFooterProps) {
  const offline = !useOnline();
  const { t } = useBookingTranslation();
  return (
    <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
      <button
        type="button"
        disabled={
          submitting ||
          (!requiresSignIn && (isSessionSoldOut || noPackageSelected)) ||
          (offline && (requiresSignIn || isFreeListing))
        }
        onClick={onPrimaryAction}
        className="gs-btn w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98] disabled:opacity-55"
      >
        {submitting ? (
          <>
            <Loader2 size={17} className="animate-spin" aria-hidden="true" />
            <span>{t('review.confirming')}</span>
          </>
        ) : requiresSignIn ? (
          t('review.signInToBook')
        ) : isSessionSoldOut ? (
          t('review.sessionSoldOut')
        ) : noPackageSelected ? (
          t('review.selectPackage')
        ) : isFreeListing ? (
          t('review.confirmFree')
        ) : (
          t('review.proceed')
        )}
      </button>
      {offline && (requiresSignIn || isFreeListing) && (
        <OfflineReason
          action={
            requiresSignIn ? t('offline.signIn') : t('offline.confirmBooking')
          }
        />
      )}
    </div>
  );
}
