import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Mail,
  MessageCircle,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../../store/auth';

export interface AccountStepProps {
  name: string;
  contact: string;
  onChangeName: (name: string) => void;
  onChangeContact: (contact: string) => void;
  onContinue: () => void;
  variant?: 'guest' | 'host';
}

function validateContact(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Please enter your Thai phone number, LINE ID, or email.';
  }
  if (trimmed.includes('@') && !trimmed.startsWith('@')) {
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    return emailPattern.test(trimmed)
      ? null
      : 'Please enter a valid email address (e.g. mint@example.com).';
  }
  if (trimmed.startsWith('@') || /^[a-zA-Z0-9._-]{3,}$/.test(trimmed)) {
    const handle = trimmed.replace(/^@/, '');
    if (handle.length >= 3) {
      return null;
    }
  }
  const phoneAllowedPattern = /^[+\d\s\-()]+$/;
  const digitCount = trimmed.replace(/\D/g, '').length;
  if (phoneAllowedPattern.test(trimmed) && digitCount >= 8) {
    return null;
  }
  return 'Enter a valid Thai phone number (8+ digits), LINE ID (e.g. @mintbkk), or email.';
}

export function AccountStep({
  name,
  contact,
  onChangeName,
  onChangeContact,
  onContinue,
  variant = 'guest',
}: AccountStepProps) {
  const { isSupabaseConfigured, user } = useAuth();
  const [nameError, setNameError] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);

  const isHost = variant === 'host';

  const looksLikePhone =
    contact.trim().length > 0 &&
    !contact.includes('@') &&
    /^[+\d]/.test(contact.trim());
  const looksLikeLineId =
    contact.trim().startsWith('@') ||
    (contact.trim().length > 0 &&
      !contact.includes('@') &&
      !/^[+\d]/.test(contact.trim()));

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nextNameError = !name.trim()
      ? isHost
        ? 'Please enter your name so guests know who is hosting.'
        : 'Please enter your name so hosts know who is joining.'
      : null;
    const nextContactError = validateContact(contact);

    setNameError(nextNameError);
    setContactError(nextContactError);

    if (!nextNameError && !nextContactError) {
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
            : 'Create your local profile in seconds.'}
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
              htmlFor="onboarding-contact"
              className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
            >
              {isSupabaseConfigured
                ? 'Thai Phone Number or LINE ID'
                : 'Email or Thai Phone Number'}
            </label>
            <div className="relative">
              {looksLikePhone ? (
                <Phone
                  size={17}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
              ) : looksLikeLineId ? (
                <MessageCircle
                  size={17}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
              ) : (
                <Mail
                  size={17}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
              )}
              <input
                id="onboarding-contact"
                type="text"
                inputMode={isSupabaseConfigured ? 'text' : 'email'}
                value={contact}
                onChange={(e) => {
                  onChangeContact(e.target.value);
                  if (contactError) setContactError(null);
                }}
                placeholder={
                  isSupabaseConfigured
                    ? '089-123-4567 or @mintbkk'
                    : 'mint@example.com or 089-123-4567'
                }
                autoComplete="tel"
                aria-invalid={Boolean(contactError)}
                aria-describedby={
                  contactError ? 'onboarding-contact-error' : undefined
                }
                className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                  contactError
                    ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                    : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                }`}
              />
            </div>
            {contactError && (
              <p
                id="onboarding-contact-error"
                role="alert"
                className="mt-1.5 text-[12.5px] font-medium text-destructive"
              >
                {contactError}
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
                  : 'Sign in with Email or Google to sync across devices'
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

        <p className="mt-3.5 text-center text-[13px] text-muted-foreground">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 transition hover:opacity-80"
          >
            Log in
          </Link>
        </p>
      </div>
    </form>
  );
}
