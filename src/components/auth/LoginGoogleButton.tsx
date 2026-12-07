import { Loader2 } from 'lucide-react';
import { GoogleLogo } from './GoogleLogo';

interface LoginGoogleButtonProps {
  loading: boolean;
  onClick: () => void;
}

export function LoginGoogleButton({
  loading,
  onClick,
}: LoginGoogleButtonProps) {
  return (
    <button
      type="button"
      disabled={loading}
      onClick={onClick}
      className="flex h-13.5 w-full items-center justify-center gap-3 rounded-2xl border border-border bg-white px-4 text-[14.5px] font-bold text-foreground shadow-2xs transition hover:border-[var(--ink)]/35 hover:bg-secondary/40 active:scale-[0.985] disabled:opacity-60"
    >
      {loading ? (
        <Loader2 size={17} className="animate-spin" aria-hidden="true" />
      ) : (
        <GoogleLogo />
      )}
      <span>Continue with Google</span>
    </button>
  );
}
