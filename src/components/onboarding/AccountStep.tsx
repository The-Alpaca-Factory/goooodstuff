import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail, ShieldCheck, User } from 'lucide-react';
import { useAuthSession } from '../../store/auth';
import { validateEmailAddress } from '../../utils/emailContactValidation';

export interface AccountStepProps {
  name: string;
  email: string;
  onChangeName: (name: string) => void;
  onChangeEmail: (email: string) => void;
  onContinue: () => void;
  variant?: 'signup' | 'guest' | 'host';
  loginHref?: string;
  guestBrowseHref?: string;
}

export function AccountStep({
  name,
  email,
  onChangeName,
  onChangeEmail,
  onContinue,
  variant = 'signup',
  loginHref = '/login',
  guestBrowseHref,
}: AccountStepProps) {
  const { isSupabaseConfigured, user } = useAuthSession();
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const isHost = variant === 'host';
  const exampleEmail = isHost ? 'ploy@goooodstuff.th' : 'mint@example.com';

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextNameError = !name.trim()
      ? isHost
        ? 'Please enter your name so guests know who is hosting.'
        : 'Please enter your name.'
      : null;
    const nextEmailError = validateEmailAddress(email, exampleEmail);

    setNameError(nextNameError);
    setEmailError(nextEmailError);

    if (!nextNameError && !nextEmailError) {
      onContinue();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-3">
        <h1 className="gs-title text-[36px] leading-[1.03] text-foreground">
          {isHost ? 'Create your host account' : "Let's get to know you"}
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">
          {isHost
            ? 'Manage workshops, bookings, and check-ins in one place.'
            : 'Enter your name and email to create your account.'}
        </p>

        <div className="mt-7 space-y-5">
          <div>
            <label
              htmlFor="onboarding-name"
              className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
            >
              Your Name
            </label>
            <div className="relative">
              <User
                size={17}
                strokeWidth={2}
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="onboarding-name"
                type="text"
                value={name}
                onChange={(e) => {
                  onChangeName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder={isHost ? 'e.g. Ploy' : 'e.g. Mint'}
                autoComplete="name"
                autoFocus
                aria-invalid={Boolean(nameError)}
                aria-describedby={
                  nameError ? 'onboarding-name-error' : undefined
                }
                className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                  nameError
                    ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                    : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                }`}
              />
            </div>
            {nameError && (
              <p
                id="onboarding-name-error"
                role="alert"
                className="mt-1.5 text-[12.5px] font-medium text-destructive"
              >
                {nameError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="onboarding-email"
              className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
            >
              Email Address
            </label>
            <div className="relative">
              <Mail
                size={17}
                strokeWidth={2}
                aria-hidden="true"
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                id="onboarding-email"
                type="email"
                inputMode="email"
                value={email}
                onChange={(e) => {
                  onChangeEmail(e.target.value);
                  if (emailError) setEmailError(null);
                }}
                placeholder={exampleEmail}
                autoComplete="email"
                aria-invalid={Boolean(emailError)}
                aria-describedby={
                  emailError ? 'onboarding-email-error' : undefined
                }
                className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                  emailError
                    ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                    : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                }`}
              />
            </div>
            {emailError && (
              <p
                id="onboarding-email-error"
                role="alert"
                className="mt-1.5 text-[12.5px] font-medium text-destructive"
              >
                {emailError}
              </p>
            )}
          </div>

          <div className="inline-flex items-center gap-2 rounded-full bg-secondary px-3.5 py-2 text-[12px] font-medium text-muted-foreground">
            <ShieldCheck
              size={14}
              strokeWidth={2.2}
              className="shrink-0 text-success"
              aria-hidden="true"
            />
            <span>
              {isSupabaseConfigured
                ? user
                  ? 'Saved securely to your Goooodstuff account'
                  : 'Used for booking confirmations and your e-tickets'
                : 'Stored locally on this device for POC testing'}
            </span>
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t border-border/60 bg-background/95 px-6 pb-7 pt-4 backdrop-blur-sm">
        <button
          type="submit"
          className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
        >
          <span>Continue</span>
          <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>

        <div className="mt-3.5 flex flex-col items-center gap-2 text-center text-[13px] text-muted-foreground">
          <p>
            Already have an account?{' '}
            <Link
              to={loginHref}
              className="font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 transition hover:opacity-80"
            >
              Log in
            </Link>
          </p>
          {guestBrowseHref && (
            <Link
              to={guestBrowseHref}
              className="text-[12.5px] font-semibold text-muted-foreground transition hover:text-foreground"
            >
              Continue as guest
            </Link>
          )}
        </div>
      </div>
    </form>
  );
}
