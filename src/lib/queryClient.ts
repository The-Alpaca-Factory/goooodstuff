import { notifyManager, QueryClient } from '@tanstack/react-query';

// The default setTimeout(0) put the first Discover cards in a later task and raised Lighthouse LCP by about 250 ms (#467).
notifyManager.setScheduler(queueMicrotask);

// No global stale time: each query sets its own. networkMode 'always' makes an offline read fail at once instead of pausing.
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        networkMode: 'always',
      },
    },
  });
}

export const queryClient = createQueryClient();
