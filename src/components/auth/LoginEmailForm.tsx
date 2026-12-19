import type { FormEvent } from 'react';
import { ArrowRight, Loader2, Mail } from 'lucide-react';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';

interface LoginEmailFormProps {
  email: string;
  error: string | null;
  submitting: boolean;
  onEmailChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function LoginEmailForm({
  email,
  error,
  submitting,
  onEmailChange,
  onSubmit,
}: LoginEmailFormProps) {
  const offline = !useOnline();
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div>
        <label
          htmlFor="login-email"
          className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
        >
          Email address
        </label>
        <div className="relative">
          <Mail
            size={17}
            strokeWidth={2}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            id="login-email"
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder="panisara@goooodstuff.th"
            autoComplete="email"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'login-auth-error' : undefined}
            className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
              error
                ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
            }`}
          />
        </div>
      </div>

      {error && (
        <p
          id="login-auth-error"
          role="alert"
          className="text-[12.5px] font-medium text-destructive"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || offline}
        className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95 disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 size={17} className="animate-spin" aria-hidden="true" />
            <span>Sending code…</span>
          </>
        ) : (
          <>
            <span>Send 6-Digit Code</span>
            <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
          </>
        )}
      </button>
      {offline && <OfflineReason action="sign in" className="mt-0" />}
    </form>
  );
}
