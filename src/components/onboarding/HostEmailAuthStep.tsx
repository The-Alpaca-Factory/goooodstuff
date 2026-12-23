import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, KeyRound, Loader2, Mail } from 'lucide-react';
import { GoogleLogo } from '../auth/GoogleLogo';
import { EXAMPLE_HOST_EMAIL } from '../../utils/emailContactValidation';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthMessage } from '../../i18n/useAuthMessage';

interface HostEmailAuthStepProps {
  otpSent: boolean;
  authEmail: string;
  otpCode: string;
  authError: string | null;
  authInfo: string | null;
  authSubmitting: boolean;
  googleLoading: boolean;
  onAuthEmailChange: (value: string) => void;
  onOtpCodeChange: (value: string) => void;
  onSendOtp: (e: FormEvent<HTMLFormElement>) => void;
  onVerifyOtp: (e: FormEvent<HTMLFormElement>) => void;
  onResendOtp: () => void;
  onGoogleSignIn: () => void;
  onChangeEmail: () => void;
}

export function HostEmailAuthStep({
  otpSent,
  authEmail,
  otpCode,
  authError,
  authInfo,
  authSubmitting,
  googleLoading,
  onAuthEmailChange,
  onOtpCodeChange,
  onSendOtp,
  onVerifyOtp,
  onResendOtp,
  onGoogleSignIn,
  onChangeEmail,
}: HostEmailAuthStepProps) {
  const { t } = useAccountTranslation();
  const authMessage = useAuthMessage();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-3">
        <h1 className="gs-title text-[36px] leading-[1.03] text-foreground">
          {t(otpSent ? 'verify.title' : 'host.signInTitle')}
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">
          {t(otpSent ? 'host.codeBody' : 'host.loginBody')}
        </p>

        {!otpSent ? (
          <form onSubmit={onSendOtp} noValidate className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="host-auth-email"
                className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
              >
                {t('host.emailAddress')}
              </label>
              <div className="relative">
                <Mail
                  size={17}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  id="host-auth-email"
                  type="email"
                  value={authEmail}
                  onChange={(e) => onAuthEmailChange(e.target.value)}
                  placeholder={EXAMPLE_HOST_EMAIL}
                  autoComplete="email"
                  autoFocus
                  aria-invalid={Boolean(authError)}
                  className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                    authError
                      ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                      : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                  }`}
                />
              </div>
            </div>

            {authError && (
              <p
                role="alert"
                className="text-[12.5px] font-medium text-destructive"
              >
                {authMessage(authError)}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
            >
              {authSubmitting ? (
                <>
                  <Loader2 size={17} className="animate-spin" />
                  <span>{t('host.sendingCode')}</span>
                </>
              ) : (
                <>
                  <span>{t('host.sendCode')}</span>
                  <ArrowRight size={17} strokeWidth={2.4} />
                </>
              )}
            </button>

            <div className="relative py-2">
              <div
                className="absolute inset-0 flex items-center"
                aria-hidden="true"
              >
                <div className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-background px-3 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t('login.or')}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={googleLoading}
              className="flex h-13 w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl border border-border bg-white px-4 text-[14.5px] font-bold text-foreground transition hover:border-[var(--ink)]/40 active:scale-[0.985] disabled:opacity-50"
            >
              {googleLoading ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <GoogleLogo />
              )}
              <span>{t('host.google')}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={onVerifyOtp} noValidate className="mt-6 space-y-4">
            {authInfo && (
              <div className="rounded-2xl border border-border bg-secondary/55 px-4 py-3 text-[13px] font-medium text-foreground">
                {authInfo}
              </div>
            )}

            <div>
              <label
                htmlFor="host-auth-otp"
                className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
              >
                {t('host.codeLabel')}
              </label>
              <div className="relative">
                <KeyRound
                  size={17}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  id="host-auth-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={otpCode}
                  onChange={(e) => onOtpCodeChange(e.target.value)}
                  placeholder="123456"
                  autoFocus
                  aria-invalid={Boolean(authError)}
                  className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[17px] font-bold tracking-[0.22em] text-foreground placeholder:tracking-normal placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                    authError
                      ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                      : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                  }`}
                />
              </div>
            </div>

            {authError && (
              <p
                role="alert"
                className="text-[12.5px] font-medium text-destructive"
              >
                {authMessage(authError)}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="gs-btn w-full bg-[var(--ink)] text-[var(--ink-foreground)] hover:opacity-95"
            >
              {authSubmitting ? (
                <>
                  <Loader2 size={17} className="animate-spin" />
                  <span>{t('verify.verifying')}</span>
                </>
              ) : (
                <>
                  <span>{t('host.verifyContinue')}</span>
                  <ArrowRight size={17} strokeWidth={2.4} />
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-1 text-[13px]">
              <button
                type="button"
                onClick={onChangeEmail}
                className="font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                {t('host.changeEmail')}
              </button>
              <button
                type="button"
                disabled={authSubmitting}
                onClick={onResendOtp}
                className="font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 hover:opacity-80"
              >
                {t('host.resendCode')}
              </button>
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-[13px] text-muted-foreground">
          {t('host.preferLogin')}{' '}
          <Link
            to="/login"
            className="font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 hover:opacity-80"
          >
            {t('host.openLogin')}
          </Link>
        </p>
      </div>
    </div>
  );
}
