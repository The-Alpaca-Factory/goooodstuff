import { useEffect, useState } from 'react';
import { hashKey, useQueryClient, type QueryKey } from '@tanstack/react-query';

export type FreshRead = 'success' | 'error' | null;

// A form may fill only from a read that really ran after it opened. isFetchedAfterMount is not enough:
// it also turns true after setQueryData, so a cache write could open the gate with old data.
export function useFreshRead(queryKey: QueryKey, enabled: boolean): FreshRead {
  const client = useQueryClient();
  const hash = hashKey(queryKey);
  const [read, setRead] = useState<{ hash: string; outcome: FreshRead }>({
    hash,
    outcome: null,
  });

  useEffect(() => {
    if (!enabled) return;
    return client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.query.queryHash !== hash) return;
      const { action } = event;
      const outcome: FreshRead =
        action.type === 'success' && !action.manual
          ? 'success'
          : action.type === 'error'
            ? 'error'
            : null;
      // A good read stays good; a failed one may still be followed by a good one
      if (outcome) {
        setRead((prev) =>
          prev.hash === hash && prev.outcome === 'success'
            ? prev
            : { hash, outcome },
        );
      }
    });
  }, [client, hash, enabled]);

  return read.hash === hash ? read.outcome : null;
}
