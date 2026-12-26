import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GooodStuffLogo } from '../components/Brand';
import { CatRunningIllustration } from '../components/BrandIllustrations';
import { readStoredAuthUserId } from '../lib/storedAuthUser';
import { discoverListingsQueryOptions } from '../services/listingCardQueries';
import { useAuthSession } from '../store/auth';
import { SESSION_WAIT_MS } from '../store/authSession';
import {
  GUSTAV_SEEN,
  hasSessionFlag,
  setSessionFlag,
} from '../utils/sessionFlag';
import { usePageTitle } from '../hooks/usePageTitle';

export const GUSTAV_MS = 1000;

export function LandingPage() {
  const { authLoading, user } = useAuthSession();
  const { t } = useTranslation();
  usePageTitle(null);
  const queryClient = useQueryClient();
  const [seen] = useState(() => hasSessionFlag(GUSTAV_SEEN));
  const [minOver, setMinOver] = useState(false);
  const [waitOver, setWaitOver] = useState(false);

  const checkingSavedSession =
    authLoading && (Boolean(user) || Boolean(readStoredAuthUserId()));

  useEffect(() => {
    if (seen) return;
    setSessionFlag(GUSTAV_SEEN);
    // Loads behind Gustav, so Discover has its cards when he leaves
    void queryClient.prefetchQuery(discoverListingsQueryOptions());
    const timer = setTimeout(() => setMinOver(true), GUSTAV_MS);
    return () => clearTimeout(timer);
  }, [seen, queryClient]);

  // The server check has no time limit of its own; Discover works while it finishes
  useEffect(() => {
    if (!checkingSavedSession) return;
    const timer = setTimeout(() => setWaitOver(true), SESSION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [checkingSavedSession]);

  if (seen || (minOver && (!checkingSavedSession || waitOver))) {
    // The live URL, not the router's: supabase-js may not have read a sign-in link's tokens yet
    const { search, hash } = window.location;
    return <Navigate to={{ pathname: '/discover', search, hash }} replace />;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-1 flex-col items-center justify-center gap-7 bg-background px-6 text-center"
    >
      <GooodStuffLogo color="brand" size="lg" />
      <div className="max-w-full animate-cat-run will-change-transform">
        <CatRunningIllustration className="h-auto w-[220px] max-w-full" />
      </div>
      <p className="text-[15px] font-medium text-muted-foreground">
        {t('justAMoment')}
      </p>
    </div>
  );
}

export default LandingPage;
