import { Link } from 'react-router-dom';
import { Lock, ShieldAlert } from 'lucide-react';

interface AdminAccessRestrictedProps {
  isSupabaseConfigured: boolean;
  hasUser: boolean;
}

export function AdminAccessRestricted({
  isSupabaseConfigured,
  hasUser,
}: AdminAccessRestrictedProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
      <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)]/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-foreground">
          <ShieldAlert size={12} aria-hidden="true" />
          ADMIN ONLY
        </span>

        <div className="mx-auto mt-6 flex h-20 w-20 items-center justify-center rounded-[26px] bg-ink text-brand shadow-md">
          <Lock size={30} strokeWidth={1.9} aria-hidden="true" />
        </div>

        <h2 className="gs-title mt-6 text-[32px] leading-[1.04] text-foreground">
          Access Restricted
        </h2>
        <p className="mx-auto mt-3 max-w-[290px] text-[14px] leading-relaxed text-muted-foreground">
          {!isSupabaseConfigured
            ? 'Host Verification requires a live Supabase connection and platform admin credentials.'
            : !hasUser
              ? 'Please sign in with a platform admin account to review pending Studio applications.'
              : 'Your account does not have platform admin access to review Studio applications.'}
        </p>

        <Link
          to="/discover"
          className="gs-btn mt-7 w-full bg-[var(--ink)] px-6 text-[var(--ink-foreground)] shadow-sm hover:opacity-95"
        >
          Back to Discover
        </Link>

        {isSupabaseConfigured && !hasUser && (
          <Link
            to="/login"
            className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 transition hover:opacity-80"
          >
            Sign in with admin account
          </Link>
        )}
      </div>
    </div>
  );
}
