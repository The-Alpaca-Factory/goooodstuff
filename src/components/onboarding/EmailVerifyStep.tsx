import {
  useRef,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthMessage } from '../../i18n/useAuthMessage';

const OTP_LENGTH = 6;

export interface EmailVerifyStepProps {
  title?: string;
  email: string;
  otpCode: string;
  submitting: boolean;
  error: string | null;
  statusMessage: string | null;
  onChangeOtp: (code: string) => void;
  onResend: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function EmailVerifyStep({
  title,
  email,
  otpCode,
  submitting,
  error,
  statusMessage,
  onChangeOtp,
  onResend,
  onSubmit,
}: EmailVerifyStepProps) {
  const { t } = useAccountTranslation();
  const authMessage = useAuthMessage();
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => otpCode[i] ?? '');
  const canVerify = otpCode.length === OTP_LENGTH && !submitting;

  const updateDigit = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      onChangeOtp(next.join(''));
      return;
    }

    // Handle multi-character input (e.g. iOS SMS/email autofill)
    const next = [...digits];
    let cursor = index;
    for (const ch of cleaned) {
      if (cursor >= OTP_LENGTH) break;
      next[cursor] = ch;
      cursor += 1;
    }
    onChangeOtp(next.join(''));
    const focusIndex = Math.min(cursor, OTP_LENGTH - 1);
    inputRefs.current[focusIndex]?.focus();
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      e.preventDefault();
      const next = [...digits];
      next[index - 1] = '';
      onChangeOtp(next.join(''));
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH);
    if (!pasted) return;
    onChangeOtp(pasted);
    const focusIndex = Math.min(pasted.length, OTP_LENGTH - 1);
    inputRefs.current[focusIndex]?.focus();
  };

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          {title ?? t('verify.title')}
        </h1>
        <p className="mt-2 text-[14px] leading-[1.45] text-muted-foreground">
          {t('verify.sentTo')}
          <br />
          <span className="break-all">{email}</span>
        </p>

        <div className="mt-6">
          <span
            id="otp-label"
            className="mb-2 block text-[14px] font-bold text-foreground"
          >
            {t('verify.otp')}
          </span>

          <div
            role="group"
            aria-labelledby="otp-label"
            className="grid grid-cols-6 gap-2"
          >
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                autoFocus={index === 0}
                maxLength={OTP_LENGTH}
                value={digit}
                aria-label={t('verify.digit', {
                  number: index + 1,
                  total: OTP_LENGTH,
                })}
                aria-invalid={Boolean(error)}
                onChange={(e) => updateDigit(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                onPaste={handlePaste}
                className={`h-14 w-full rounded-2xl border bg-card text-center text-[18px] font-semibold text-foreground transition focus:outline-none ${
                  error
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                }`}
              />
            ))}
          </div>

          <div className="mt-4 flex items-center gap-2 text-[14px] text-muted-foreground">
            <span>{t('verify.noCode')}</span>
            <button
              type="button"
              disabled={submitting}
              onClick={onResend}
              className="cursor-pointer text-[16px] font-bold text-foreground transition hover:opacity-75 disabled:opacity-50"
            >
              {t('verify.resend')}
            </button>
          </div>

          {statusMessage && (
            <p
              role="status"
              className="mt-3 flex items-start gap-1.5 text-[12.5px] font-medium text-success-foreground"
            >
              <CheckCircle2
                size={14}
                className="mt-0.5 shrink-0 text-success"
                aria-hidden="true"
              />
              <span>{statusMessage}</span>
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="mt-3 flex items-start gap-1.5 text-[12.5px] font-medium text-destructive"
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
          disabled={!canVerify}
          className={`gs-btn w-full normal-case! tracking-[0.06em]! ${
            canVerify
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          {submitting ? (
            <>
              <Loader2 size={17} className="animate-spin" aria-hidden="true" />
              <span>{t('verify.verifying')}</span>
            </>
          ) : (
            <span>{t('verify.verify')}</span>
          )}
        </button>
      </div>
    </form>
  );
}
