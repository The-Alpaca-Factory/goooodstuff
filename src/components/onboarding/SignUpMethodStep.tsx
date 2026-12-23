import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, ShieldCheck } from 'lucide-react';
import { LoginGoogleButton } from '../auth/LoginGoogleButton';
import { LoginOrDivider } from '../auth/LoginOrDivider';
import { EXAMPLE_GUEST_EMAIL } from '../../utils/emailContactValidation';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthMessage } from '../../i18n/useAuthMessage';

export interface SignUpMethodStepProps {
  email: string;
  submitting: boolean;
  googleLoading: boolean;
  error: string | null;
  oauthError: string | null;
  loginHref: string;
  onChangeEmail: (email: string) => void;
  onGoogleSignUp: () => void;
  onSubmitEmail: (e: FormEvent<HTMLFormElement>) => void;
}

export function SignUpMethodStep({
  email,
  submitting,
  googleLoading,
  error,
  oauthError,
  loginHref,
  onChangeEmail,
  onGoogleSignUp,
  onSubmitEmail,
}: SignUpMethodStepProps) {
  const { t } = useAccountTranslation();
  const authMessage = useAuthMessage();
  const canContinue = Boolean(email.trim() && !submitting);

  return (
    <form
      onSubmit={onSubmitEmail}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          {t('signup.title')}
        </h1>
        <p className="mt-2 text-[14px] leading-[1.45] text-muted-foreground">
          {t('signup.subtitle')}
        </p>

        <div className="mt-6 flex flex-col gap-4">
          <div>
            <LoginGoogleButton
              loading={googleLoading}
              label={t('signup.google')}
              onClick={onGoogleSignUp}
            />
            {oauthError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-destructive"
              >
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{authMessage(oauthError)}</span>
              </div>
            )}
          </div>

          <LoginOrDivider />

          <div className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="signup-email"
                className="mb-2 block text-[14px] font-bold text-foreground"
              >
                {t('login.email')}
              </label>
              <input
                id="signup-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => onChangeEmail(e.target.value)}
                placeholder={EXAMPLE_GUEST_EMAIL}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'signup-email-error' : undefined}
                className={`h-14 w-full rounded-2xl border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                  error
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                }`}
              />
              {error && (
                <p
                  id="signup-email-error"
                  role="alert"
                  className="mt-1.5 flex items-start gap-1.5 text-[12.5px] font-medium text-destructive"
                >
                  <AlertCircle
                    size={14}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{authMessage(error)}</span>
                </p>
              )}
            </div>

            <div className="flex h-[34px] items-center gap-2 rounded-full bg-secondary px-3.5 text-[11px] font-medium text-muted-foreground">
              <ShieldCheck
                size={14}
                strokeWidth={2.2}
                className="shrink-0 text-success"
                aria-hidden="true"
              />
              <span>{t('signup.emailUse')}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
        <button
          type="submit"
          disabled={!canContinue}
          className={`gs-btn w-full ${
            canContinue
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          {submitting ? (
            <>
              <Loader2 size={17} className="animate-spin" aria-hidden="true" />
              <span>{t('signup.sendingCode')}</span>
            </>
          ) : (
            <>
              <span>{t('role.continue')}</span>
              <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
            </>
          )}
        </button>

        <p className="mt-3 flex items-center justify-center gap-2 text-center text-[14px] text-muted-foreground">
          <span>{t('role.haveAccount')}</span>
          <Link
            to={loginHref}
            className="text-[16px] font-bold text-foreground transition hover:opacity-75"
          >
            {t('login.logIn')}
          </Link>
        </p>
      </div>
    </form>
  );
}
