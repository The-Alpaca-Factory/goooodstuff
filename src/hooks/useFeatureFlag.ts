import { useQuery } from '@tanstack/react-query';
import type { FeatureFlagKey } from '../../shared/lib/featureFlags';
import { queryKeys } from '../lib/queryKeys';
import { ownRead } from '../lib/ownRead';
import { fetchFeatureFlags } from '../services/featureFlagsService';
import { useAuthSession } from '../store/auth';

export const FEATURE_FLAGS_STALE_MS = 60_000;

// Off while loading and on any error, so a flagged control never appears and then vanishes
export function useFeatureFlag(key: FeatureFlagKey): boolean {
  return useFeatureFlagAnswer(key) === true;
}

// Undefined until the Worker answers, for a caller that must tell "off" from "not known yet"
export function useFeatureFlagAnswer(key: FeatureFlagKey): boolean | undefined {
  const { data } = useFeatureFlagsQuery();
  return data ? data[key] === true : undefined;
}

export function useFeatureFlagsQuery() {
  const { authLoading, user } = useAuthSession();
  return useQuery({
    // The key changes on sign-in and sign-out, which refetches the flags for the new User
    queryKey: queryKeys.featureFlags(user?.id ?? null),
    queryFn: (context) => ownRead(context, () => fetchFeatureFlags()),
    enabled: !authLoading,
    staleTime: FEATURE_FLAGS_STALE_MS,
    retry: false,
  });
}
