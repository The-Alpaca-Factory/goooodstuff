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

export function BookingsSignInPrompt() {
  return (
    <div className="flex h-full min-h-[420px] flex-col items-center justify-center px-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Lock size={24} />
      </div>
      <h2 className="gs-title mt-5 text-[28px] text-foreground">
        Sign in for your Tickets
      </h2>
      <p className="mt-2 max-w-[270px] text-[14px] leading-relaxed text-muted-foreground">
        View your confirmed Bookings, check-in QR Tickets, and past sessions
        across devices.
      </p>
      <Link
        to="/login?redirect=%2Fbookings"
        state={{ from: '/bookings' }}
        className="gs-btn mt-7 w-full max-w-[300px] bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
      >
        SIGN IN
      </Link>
    </div>
  );
}

export function BookingsLoading() {
  return (
    <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 text-center">
      <Loader2 size={24} className="animate-spin text-muted-foreground" />
      <p className="text-sm font-medium text-muted-foreground">
        Loading your bookings…
      </p>
    </div>
  );
}

export function BookingsLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  if (!useOnline()) {
    return <OfflineScreen onRetry={onRetry} what="your bookings" />;
  }
  return (
    <div className="mt-6 rounded-3xl border border-destructive/25 bg-destructive/6 p-5 text-center">
      <AlertCircle
        size={22}
        className="mx-auto text-destructive"
        aria-hidden="true"
      />
      <p className="mt-2 text-sm font-bold text-foreground">
        Couldn&apos;t load your bookings
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{message}</p>
      <button
        type="button"
        onClick={() => onRetry()}
        className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-ink-foreground"
      >
        <RefreshCw size={13} aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}

export function BookingsEmptyTab({ activeTab }: { activeTab: BookingTab }) {
  return (
    <div className="flex h-full min-h-[400px] flex-col items-center justify-center px-4 text-center">
      {activeTab === 'upcoming' ? (
        <>
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
            <CalendarCheck size={24} />
          </div>
          <h2 className="gs-title mt-5 text-[28px] text-foreground">
            No bookings yet
          </h2>
          <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
            Once you book a listing it will show up here with the date, time,
            meeting point, and your Ticket.
          </p>
          <Link
            to="/discover"
            className="gs-btn mt-7 w-full max-w-[300px] bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
          >
            EXPLORE LISTINGS
          </Link>
        </>
      ) : activeTab === 'completed' ? (
        <>
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
            <CheckCircle2 size={24} />
          </div>
          <h2 className="gs-title mt-5 text-[28px] text-foreground">
            Nothing completed yet
          </h2>
          <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
            Sessions you&apos;ve checked into will appear here.
          </p>
        </>
      ) : (
        <>
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
            <CalendarX2 size={24} />
          </div>
          <h2 className="gs-title mt-5 text-[28px] text-foreground">
            No cancellations
          </h2>
          <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
            Cancelled or refunded bookings will appear here.
          </p>
        </>
      )}
    </div>
  );
}
