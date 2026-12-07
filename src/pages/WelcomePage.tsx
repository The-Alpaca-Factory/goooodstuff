import { Link } from 'react-router-dom';
import { CatRunningIllustration, GooodStuffLogo } from '../components/Brand';

export function WelcomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-between bg-background px-6 pb-8 pt-10">
      <div className="mt-2 flex flex-col items-center">
        <GooodStuffLogo color="brand" size="lg" showTagline />
      </div>

      <div className="my-auto flex items-center justify-center py-4">
        <div className="max-w-full animate-cat-run will-change-transform">
          <CatRunningIllustration className="h-auto w-[250px] max-w-full" />
        </div>
      </div>

      <div className="flex w-full flex-col gap-3">
        <Link
          to="/onboarding"
          className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
        >
          Sign Up
        </Link>
        <Link
          to="/login"
          className="gs-btn w-full border-2 border-[var(--brand)] bg-white text-success hover:bg-[var(--brand)]/5"
        >
          Log In
        </Link>
      </div>
    </main>
  );
}

export default WelcomePage;
