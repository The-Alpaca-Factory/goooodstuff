import { Link } from 'react-router-dom';
import { Loader2, Lock, Users } from 'lucide-react';

export function GuestsSignInRequired() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-background px-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Lock size={24} />
      </div>
      <h1 className="gs-title mt-5 text-[28px] text-foreground">
        Sign in to view Guest List
      </h1>
      <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
        Sign in as your Studio Host account to review Transfer Slips, add
        walk-in guests, and check people in.
      </p>
      <Link
        to="/login"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground shadow-sm"
      >
        SIGN IN
      </Link>
    </div>
  );
}

export function GuestsLoading() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-background px-8 text-center">
      <Loader2 size={26} className="animate-spin text-muted-foreground" />
      <p className="text-[13px] font-semibold text-muted-foreground">
        Loading Guest List…
      </p>
    </div>
  );
}

export function GuestsListingNotFound({
  loadError,
}: {
  loadError: string | null;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-background px-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
        <Users size={24} />
      </div>
      <h1 className="gs-title mt-5 text-[30px] text-foreground">
        Workshop not found
      </h1>
      <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
        {loadError ||
          "We couldn't find this workshop's guest list. It may have been removed."}
      </p>
      <Link
        to="/host"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground shadow-sm"
      >
        BACK TO HOST STUDIO
      </Link>
    </div>
  );
}
