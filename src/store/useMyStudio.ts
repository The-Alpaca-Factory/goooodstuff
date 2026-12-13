import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudioRow } from '../lib/supabase';
import { fetchMyStudio } from '../services/studioService';
import { useAccount, useAuthSession } from './auth';

export interface UseMyStudioOptions {
  enabled?: boolean;
  onLoaded?: (studio: StudioRow | null) => void;
  refetchKey?: unknown;
}

export interface UseMyStudioResult {
  studio: StudioRow | null;
  setStudio: (studio: StudioRow | null) => void;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

export function useMyStudio(
  options: UseMyStudioOptions = {},
): UseMyStudioResult {
  const { enabled = true, onLoaded, refetchKey } = options;
  const { user, authLoading } = useAuthSession();
  const { dbStudio } = useAccount();

  const [studio, setStudio] = useState<StudioRow | null>(dbStudio);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  useEffect(() => {
    if (!enabled || authLoading) return;
    if (!user) {
      setStudio(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void fetchMyStudio().then((res) => {
      if (cancelled) return;
      if (res.error) {
        setError(res.error);
      } else {
        setStudio(res.studio);
        onLoadedRef.current?.(res.studio);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, authLoading, user, refetchKey, reloadCount]);

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  return { studio, setStudio, loading, error, reload };
}
