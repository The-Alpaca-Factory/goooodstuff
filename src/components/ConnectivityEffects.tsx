import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { connectivity } from '../lib/connectivity';
import { queryKeys } from '../lib/queryKeys';

// Starts the browser listeners once and loads the current screen's data again on reconnect.
export function ConnectivityEffects() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const onOffline = () => connectivity.handleBrowserOffline();
    const onOnline = () => connectivity.handleBrowserOnline();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    connectivity.start();
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      connectivity.stop();
    };
  }, []);

  useEffect(
    () =>
      connectivity.onReconnect(() => {
        // A first Discover load sent while offline must not be joined by the new read
        void queryClient.cancelQueries({
          queryKey: queryKeys.discoverListings(),
        });
        // Only mounted queries refetch, and their data stays on screen meanwhile
        void queryClient.invalidateQueries();
      }),
    [queryClient],
  );

  return null;
}
