import { Link, Navigate } from 'react-router-dom';
import { GooodStuffLogo } from '../components/Brand';
import { CatRunningIllustration } from '../components/BrandIllustrations';
import { useProfileSlice } from '../store/appStore';
import { useAuthSession } from '../store/auth';
import { isUserSignedIn } from '../utils/authStatus';

export function WelcomePage() {
  const { isSupabaseConfigured, authLoading, user } = useAuthSession();
  const { profile } = useProfileSlice();
  const signedIn = isUserSignedIn({
    isSupabaseConfigured,
    hasSupabaseUser: Boolean(user),
    isLocalAuthenticated: Boolean(profile.isAuthenticated),
  });

  if (!authLoading && signedIn) {
    return <Navigate to="/discover" replace />;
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
          GET THE GOOOODSTUFF
        </Link>
        <Link
          to="/login"
          className="gs-btn w-full border-[1.5px] border-[var(--brand)] bg-card text-success hover:bg-[var(--brand)]/5"
        >
          LOG IN
        </Link>
        <Link
          to="/discover"
          className="py-1 text-[16px] font-bold text-foreground transition hover:opacity-75"
        >
          Continue as guest
        </Link>
      </div>
    </main>
  );
}

export default WelcomePage;
