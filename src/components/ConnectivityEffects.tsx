import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { connectivity } from '../lib/connectivity';
import { useAppActions } from '../store/appStore';

// Starts the browser listeners once and loads the current screen's data again on reconnect.
export function ConnectivityEffects() {
  const queryClient = useQueryClient();
  const { refreshLoadedListings } = useAppActions();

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
        // Only mounted queries refetch, and their data stays on screen meanwhile
        void queryClient.invalidateQueries();
        void refreshLoadedListings();
      }),
    [queryClient, refreshLoadedListings],
  );

  return null;
}
