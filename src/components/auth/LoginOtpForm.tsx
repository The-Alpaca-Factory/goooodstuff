import type { FormEvent } from 'react';
import { ArrowRight, CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';

interface LoginOtpFormProps {
  otpCode: string;
  error: string | null;
  statusMessage: string | null;
  submitting: boolean;
  onOtpCodeChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onUseDifferentEmail: () => void;
  onResend: () => void;
}

export function LoginOtpForm({
  otpCode,
  error,
  statusMessage,
  submitting,
  onOtpCodeChange,
  onSubmit,
  onUseDifferentEmail,
  onResend,
}: LoginOtpFormProps) {
  const offline = !useOnline();
  return (
    <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
      {statusMessage && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-success/25 bg-success/8 px-3.5 py-3 text-[12.5px] font-medium leading-snug text-foreground">
          <CheckCircle2
            size={16}
            strokeWidth={2.2}
            className="mt-0.5 shrink-0 text-success"
            aria-hidden="true"
          />
          <span>{statusMessage}</span>
        </div>
      )}

      <div>
        <label
          htmlFor="login-otp"
          className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
        >
          6-digit verification code
        </label>
        <div className="relative">
          <KeyRound
            size={17}
            strokeWidth={2}
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            id="login-otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otpCode}
            onChange={(e) => onOtpCodeChange(e.target.value)}
            placeholder="123456"
            autoFocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'login-auth-error' : undefined}
            className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[18px] font-bold tracking-[0.28em] text-foreground placeholder:tracking-normal placeholder:font-medium placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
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
            <span>Verifying…</span>
          </>
        ) : (
          <>
            <span>Verify & Sign In</span>
            <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
          </>
        )}
      </button>
      {offline && <OfflineReason action="sign in" className="mt-0" />}

      <div className="flex items-center justify-between pt-1 text-[12.5px] font-semibold">
        <button
          type="button"
          disabled={submitting}
          onClick={onUseDifferentEmail}
          className="text-muted-foreground underline underline-offset-4 transition hover:text-foreground"
        >
          Use a different email
        </button>
        <button
          type="button"
          disabled={submitting || offline}
          onClick={onResend}
          className="text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 transition hover:opacity-80"
        >
          Resend code
        </button>
      </div>
    </form>
  );
}
