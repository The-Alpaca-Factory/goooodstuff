import { type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { EmailCodeFields, OTP_LENGTH } from '../auth/EmailCodeFields';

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
  const canVerify = otpCode.length === OTP_LENGTH && !submitting;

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

        <EmailCodeFields
          otpCode={otpCode}
          submitting={submitting}
          error={error}
          statusMessage={statusMessage}
          onChangeOtp={onChangeOtp}
          onResend={onResend}
        />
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
