import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';

export function CheckoutListingNotFound({
  children,
  onRetry,
}: {
  children?: ReactNode;
  onRetry?: () => void;
}) {
  const online = useOnline();
  if (!online && onRetry) {
    return <OfflineScreen onRetry={onRetry} what="this listing" />;
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <h1 className="gs-title text-3xl text-foreground">Listing not found</h1>
      {children}
      <Link
        to="/discover"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
      >
        Back to Discover
      </Link>
    </div>
  );
}
