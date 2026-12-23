import {
  AlertCircle,
  CalendarCheck,
  CalendarX2,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BookingTab } from '../../types';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

export function BookingsSignInPrompt() {
  const { t } = useBookingTranslation();
  return (
    <div className="flex h-full min-h-[420px] flex-col items-center justify-center px-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Lock size={24} />
      </div>
      <h2 className="gs-title mt-5 text-[28px] text-foreground">
        {t('bookings.signInTitle')}
      </h2>
      <p className="mt-2 max-w-[270px] text-[14px] leading-relaxed text-muted-foreground">
        {t('bookings.signInBody')}
      </p>
      <Link
        to="/login?redirect=%2Fbookings"
        state={{ from: '/bookings' }}
        className="gs-btn mt-7 w-full max-w-[300px] bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
      >
        {t('common.signInUpper')}
      </Link>
    </div>
  );
}

export function BookingsLoading() {
  const { t } = useBookingTranslation();
  return (
    <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 text-center">
      <Loader2 size={24} className="animate-spin text-muted-foreground" />
      <p className="text-sm font-medium text-muted-foreground">
        {t('loading.bookings')}
      </p>
    </div>
  );
}

export function BookingsLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useBookingTranslation();
  if (!useOnline()) {
    return <OfflineScreen onRetry={onRetry} what={t('offline.yourBookings')} />;
  }
  return (
    <div className="mt-6 rounded-3xl border border-destructive/25 bg-destructive/6 p-5 text-center">
      <AlertCircle
        size={22}
        className="mx-auto text-destructive"
        aria-hidden="true"
      />
      <p className="mt-2 text-sm font-bold text-foreground">
        {t('bookings.loadFailedTitle')}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {t('bookings.loadFailedBody')}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-ink-foreground"
      >
        <RefreshCw size={13} aria-hidden="true" />
        {t('common.tryAgain')}
      </button>
    </div>
  );
}

export function BookingsEmptyTab({ activeTab }: { activeTab: BookingTab }) {
  const { t } = useBookingTranslation();
  return (
    <div className="flex h-full min-h-[400px] flex-col items-center justify-center px-4 text-center">
      {activeTab === 'upcoming' ? (
        <>
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
            <CalendarCheck size={24} />
          </div>
          <h2 className="gs-title mt-5 text-[28px] text-foreground">
            {t('bookings.emptyUpcomingTitle')}
          </h2>
          <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
            {t('bookings.emptyUpcomingBody')}
          </p>
          <Link
            to="/discover"
            className="gs-btn mt-7 w-full max-w-[300px] bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
          >
            {t('bookings.explore')}
          </Link>
        </>
      ) : activeTab === 'completed' ? (
        <>
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
            <CheckCircle2 size={24} />
          </div>
          <h2 className="gs-title mt-5 text-[28px] text-foreground">
            {t('bookings.emptyCompletedTitle')}
          </h2>
          <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
            {t('bookings.emptyCompletedBody')}
          </p>
        </>
      ) : (
        <>
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
            <CalendarX2 size={24} />
          </div>
          <h2 className="gs-title mt-5 text-[28px] text-foreground">
            {t('bookings.emptyCancelledTitle')}
          </h2>
          <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
            {t('bookings.emptyCancelledBody')}
          </p>
        </>
      )}
    </div>
  );
}
