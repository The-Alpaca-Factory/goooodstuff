import { QueryClient } from '@tanstack/react-query';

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
