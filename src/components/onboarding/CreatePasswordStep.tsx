import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import {
  evaluatePasswordRules,
  passwordsMatch,
} from '../../utils/passwordValidation';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthMessage } from '../../i18n/useAuthMessage';

export interface CreatePasswordStepProps {
  password: string;
  confirmPassword: string;
  submitting: boolean;
  error: string | null;
  onChangePassword: (value: string) => void;
  onChangeConfirmPassword: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  // Set when the auth server wants an emailed code before it takes a new password
  emailCode?: {
    email: string;
    value: string;
    statusMessage: string | null;
    resending: boolean;
    onChange: (value: string) => void;
    onResend: () => void;
  };
}

export function CreatePasswordStep({
  password,
  confirmPassword,
  submitting,
  error,
  onChangePassword,
  onChangeConfirmPassword,
  onSubmit,
  emailCode,
}: CreatePasswordStepProps) {
  const { t } = useAccountTranslation();
  const authMessage = useAuthMessage();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const rules = evaluatePasswordRules(password);
  const isMatching = passwordsMatch(password, confirmPassword);
  const showMismatch =
    confirmPassword.length > 0 && password !== confirmPassword;
  const canContinue =
    rules.isValid &&
    isMatching &&
    !submitting &&
    (!emailCode || emailCode.value.length === 6);

  const ruleItems = [
    { label: t('password.ruleLength'), met: rules.minLength },
    { label: t('password.ruleCase'), met: rules.hasUpperAndLower },
    { label: t('password.ruleNumber'), met: rules.hasNumber },
  ];

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          {t('password.title')}
        </h1>

        <div className="mt-6 flex flex-col gap-6">
          <div>
            <label
              htmlFor="create-password-new"
              className="mb-2 block text-[14px] font-bold text-foreground"
            >
              {t('password.new')}
            </label>
            <div className="relative">
              <input
                id="create-password-new"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                autoFocus
                value={password}
                onChange={(e) => onChangePassword(e.target.value)}
                className="h-14 w-full rounded-2xl border border-border bg-card pl-3.5 pr-12 text-[14px] text-foreground transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={t(
                  showPassword ? 'login.hidePassword' : 'login.showPassword',
                )}
                className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
              >
                {showPassword ? (
                  <Eye size={20} strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <EyeOff size={20} strokeWidth={1.9} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <ul
            aria-label={t('password.requirements')}
            className="flex flex-col gap-1.5"
          >
            {ruleItems.map((item) => (
              <li key={item.label} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full transition-colors ${
                    item.met ? 'bg-success text-white' : 'bg-border text-white'
                  }`}
                >
                  <Check size={9} strokeWidth={3.2} />
                </span>
                <span
                  className={`text-[12px] tracking-[0.02em] transition-colors ${
                    item.met
                      ? 'font-medium text-success-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  {item.label}
                </span>
              </li>
            ))}
          </ul>

          <div>
            <label
              htmlFor="create-password-confirm"
              className="mb-2 block text-[14px] font-bold text-foreground"
            >
              {t('password.confirm')}
            </label>
            <div className="relative">
              <input
                id="create-password-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => onChangeConfirmPassword(e.target.value)}
                aria-invalid={showMismatch || Boolean(error)}
                className={`h-14 w-full rounded-2xl border bg-card pl-3.5 pr-12 text-[14px] text-foreground transition focus:outline-none ${
                  showMismatch
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={t(
                  showConfirm ? 'password.hideConfirm' : 'password.showConfirm',
                )}
                className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
              >
                {showConfirm ? (
                  <Eye size={20} strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <EyeOff size={20} strokeWidth={1.9} aria-hidden="true" />
                )}
              </button>
            </div>
            {showMismatch && (
              <p
                role="alert"
                className="mt-1.5 text-[12.5px] font-medium text-destructive"
              >
                {t('errors.passwordMismatch')}
              </p>
            )}
          </div>

          {emailCode && (
            <div>
              <label
                htmlFor="create-password-code"
                className="mb-2 block text-[14px] font-bold text-foreground"
              >
                {t('password.code')}
              </label>
              <p
                id="create-password-code-hint"
                className="mb-2 break-words text-[14px] leading-[1.45] text-muted-foreground"
              >
                {t('password.codeHint', { email: emailCode.email })}
              </p>
              <input
                id="create-password-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={emailCode.value}
                onChange={(e) =>
                  emailCode.onChange(
                    e.target.value.replace(/\D/g, '').slice(0, 6),
                  )
                }
                aria-describedby="create-password-code-hint"
                className="h-14 w-full rounded-2xl border border-border bg-card px-3.5 text-[18px] font-semibold tracking-[0.3em] text-foreground transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
              />
              <button
                type="button"
                disabled={submitting || emailCode.resending}
                onClick={emailCode.onResend}
                className="mt-3 cursor-pointer text-[14px] font-bold text-foreground transition hover:opacity-75 disabled:opacity-50"
              >
                {t('verify.resend')}
              </button>
              {emailCode.statusMessage && (
                <p
                  role="status"
                  className="mt-2 text-[12.5px] font-medium text-success-foreground"
                >
                  {emailCode.statusMessage}
                </p>
              )}
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="flex items-start gap-1.5 text-[12.5px] font-medium text-destructive"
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
      </div>

      <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
        <button
          type="submit"
          disabled={!canContinue}
          className={`gs-btn w-full normal-case! tracking-[0.06em]! ${
            canContinue
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          {submitting ? (
            <>
              <Loader2 size={17} className="animate-spin" aria-hidden="true" />
              <span>{t('password.saving')}</span>
            </>
          ) : (
            <span>{t('password.continue')}</span>
          )}
        </button>
      </div>
    </form>
  );
}
