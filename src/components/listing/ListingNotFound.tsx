import { Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';

export function ListingNotFound({ onRetry }: { onRetry?: () => void }) {
  const online = useOnline();
  if (!online && onRetry) {
    return <OfflineScreen onRetry={onRetry} what="this listing" />;
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Sparkles size={26} />
      </div>
      <h1 className="gs-title mt-5 text-3xl text-foreground">
        Listing not found
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This listing may be paused, moved, or no longer available. Explore
        what&apos;s on in Bangkok right now.
      </p>
      <Link
        to="/discover"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
      >
        Back to Discover
      </Link>
    </div>
  );
}
