import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router-dom';
import { GooodStuffLogo } from '../components/Brand';
import { CatRunningIllustration } from '../components/BrandIllustrations';
import { LoadingScreen } from '../components/LoadingScreen';
import { readStoredAuthUserId } from '../lib/storedAuthUser';
import { useAuthSession } from '../store/auth';
import { SESSION_WAIT_MS } from '../store/authSession';
import { isUserSignedIn } from '../utils/authStatus';

export function WelcomePage() {
  const { authLoading, user, offlineUserId } = useAuthSession();
  const { t } = useTranslation();
  const signedIn = isUserSignedIn({
    hasSupabaseUser: Boolean(user),
  });

  const checkingSavedSession =
    authLoading && (signedIn || Boolean(readStoredAuthUserId()));
  const [waitOver, setWaitOver] = useState(false);

  // The server check has no time limit of its own; Discover works while it finishes
  useEffect(() => {
    if (!checkingSavedSession) return;
    const timer = setTimeout(() => setWaitOver(true), SESSION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [checkingSavedSession]);

  // A saved session that waits for a connection still belongs to a signed-in User
  if (
    (!authLoading && (signedIn || offlineUserId)) ||
    (checkingSavedSession && waitOver)
  ) {
    return <Navigate to="/discover" replace />;
  }

  // Only with a saved session, so a new visitor sees Welcome at once
  if (checkingSavedSession) {
    return <LoadingScreen message={t('justAMoment')} />;
  }

  return (
    <main className="flex flex-1 flex-col items-center justify-between bg-background px-6 pb-10 pt-14">
      <div className="flex flex-col items-center">
        <GooodStuffLogo color="brand" size="lg" showTagline />
      </div>

      <div className="my-auto flex items-center justify-center py-6">
        <div className="max-w-full animate-cat-run will-change-transform">
          <CatRunningIllustration className="h-auto w-[220px] max-w-full" />
        </div>
      </div>

      <div className="flex w-full flex-col items-center gap-4">
        <Link
          to="/onboarding"
          className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95"
        >
          {t('welcome.start')}
        </Link>
        <Link
          to="/login"
          className="gs-btn w-full border-[1.5px] border-[var(--brand)] bg-card text-success-foreground hover:bg-[var(--brand)]/5"
        >
          {t('welcome.logIn')}
        </Link>
        <Link
          to="/discover"
          className="py-1 text-[16px] font-bold text-foreground transition hover:opacity-75"
        >
          {t('welcome.continueAsGuest')}
        </Link>
      </div>
    </main>
  );
}

export default WelcomePage;
