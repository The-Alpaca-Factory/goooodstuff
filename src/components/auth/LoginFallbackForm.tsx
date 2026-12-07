import type { FormEvent } from 'react';
import { ArrowRight, Mail, Phone, Sparkles } from 'lucide-react';
import { looksLikePhoneContact } from '../../utils/emailContactValidation';

interface LoginFallbackFormProps {
  contact: string;
  error: string | null;
  onContactChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function LoginFallbackForm({
  contact,
  error,
  onContactChange,
  onSubmit,
}: LoginFallbackFormProps) {
  const looksLikePhone = looksLikePhoneContact(contact);

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="mt-7 space-y-4"
    >
      <div>
        <label
          htmlFor="login-contact"
          className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
        >
          Email or Thai phone number
        </label>
        <div className="relative">
          {looksLikePhone ? (
            <Phone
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
            id="login-contact"
            type="text"
            inputMode="email"
            value={contact}
            onChange={(e) => onContactChange(e.target.value)}
            placeholder="panisara@goooodstuff.th or 081-234-5678"
            autoComplete="username"
            autoFocus
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'login-contact-error' : undefined}
            className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
              error
                ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
            }`}
          />
        </div>

        {error && (
          <p
            id="login-contact-error"
            role="alert"
            className="mt-1.5 text-[12.5px] font-medium text-destructive"
          >
            {error}
          </p>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-2xl bg-secondary/70 px-3.5 py-2.5 text-[12px] leading-snug text-muted-foreground">
        <Sparkles
          size={14}
          strokeWidth={2.2}
          className="mt-0.5 shrink-0 text-success"
          aria-hidden="true"
        />
        <span>
          Static preview mode — instant demo sign-in with local browser
          storage.
        </span>
      </div>

      <button
        type="submit"
        className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
      >
        <span>Log In</span>
        <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
      </button>
    </form>
  );
}
