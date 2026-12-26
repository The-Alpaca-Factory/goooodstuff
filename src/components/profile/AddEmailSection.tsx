import { useState, type FormEvent } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';
import { useAuthMessage } from '../../i18n/useAuthMessage';
import { useAuthFormState } from '../../hooks/useAuthFormState';
import { useEmailOtp } from '../../hooks/useEmailOtp';
import { useAccount, useAuthSession } from '../../store/auth';
import { useAuthActions } from '../../store/useAuthActions';
import { EXAMPLE_GUEST_EMAIL } from '../../utils/emailContactValidation';
import { EmailCodeFields, OTP_LENGTH } from '../auth/EmailCodeFields';

interface AddEmailSectionProps {
  showToast: (message: string) => void;
}

export function AddEmailSection({ showToast }: AddEmailSectionProps) {
  const { user } = useAuthSession();
  const { dbProfile } = useAccount();
  // The saved session can be older than an address added on another device; the profile is read from the database
  if (!user || user.email || dbProfile?.email) return null;
  // Keyed: a typed address and code must not pass to another User
  return <AddEmailCard key={user.id} userId={user.id} showToast={showToast} />;
}

function AddEmailCard({
  userId,
  showToast,
}: AddEmailSectionProps & { userId: string }) {
  const { t } = useProfileTranslation();
  const { t: tAccount } = useAccountTranslation();
  const authMessage = useAuthMessage();
  const { startEmailChange, verifyEmailChange } = useAuthActions();
  const [email, setEmail] = useState('');
  const address = email.trim().toLowerCase();
  const form = useAuthFormState();
  const { error, submitting, statusMessage } = form;
  const otp = useEmailOtp({
    form,
    exampleEmail: EXAMPLE_GUEST_EMAIL,
    sendOtp: (value) => startEmailChange(userId, value),
    verifyOtp: (value, code) => verifyEmailChange(userId, value, code),
    trimCode: true,
    shortCodeMessage: 'Enter the 6-digit code sent to your email.',
    resendInfo: () => tAccount('resendInfo', { email: address }),
    clearInfoOnResend: true,
    onOwnerChanged: () => setEmail(''),
  });

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!otp.sent) {
      await otp.send(email);
      return;
    }
    if (await otp.verify(email)) showToast(t('addEmail.added'));
  };

  const canSubmit =
    !submitting &&
    (otp.sent ? otp.code.length === OTP_LENGTH : Boolean(address));

  return (
    <section aria-labelledby="add-email-title">
      <h3
        id="add-email-title"
        className="text-[15px] font-bold text-foreground"
      >
        {t('addEmail.title')}
      </h3>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="mt-3 rounded-3xl border border-border bg-card p-4"
      >
        {otp.sent ? (
          <>
            <p className="text-[13px] text-muted-foreground">
              {tAccount('verify.sentTo')}
              <br />
              <span className="break-all">{address}</span>
            </p>
            <EmailCodeFields
              otpCode={otp.code}
              submitting={submitting}
              error={error}
              statusMessage={statusMessage}
              onChangeOtp={otp.changeCode}
              onResend={() => void otp.resend(email)}
            />
          </>
        ) : (
          <>
            <p className="text-[13px] text-muted-foreground">
              {t('addEmail.body')}
            </p>
            <label
              htmlFor="profile-add-email"
              className="mb-1.5 mt-3 block text-[12px] font-bold text-foreground"
            >
              {t('addEmail.email')}
            </label>
            <input
              id="profile-add-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                form.clearErrorOnEdit();
              }}
              placeholder={EXAMPLE_GUEST_EMAIL}
              aria-invalid={Boolean(error)}
              className="h-11 w-full rounded-xl border border-border bg-white px-3.5 text-[14px] font-medium text-foreground placeholder:text-muted-foreground/75 focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10 aria-invalid:border-destructive"
            />
            {error && (
              <p
                role="alert"
                className="mt-2 flex items-start gap-1.5 text-[12.5px] font-medium text-destructive"
              >
                <AlertCircle
                  size={14}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{authMessage(error)}</span>
              </p>
            )}
          </>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="mt-4 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--ink)] px-4 text-[13px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-50"
        >
          {submitting && (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          )}
          <span>
            {otp.sent
              ? tAccount(submitting ? 'verify.verifying' : 'verify.verify')
              : t(submitting ? 'addEmail.sending' : 'addEmail.send')}
          </span>
        </button>

        {otp.sent && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              otp.restart();
              form.setStatusMessage(null);
            }}
            className="mt-3 w-full cursor-pointer text-[13px] font-bold text-foreground transition hover:opacity-75 disabled:opacity-50"
          >
            {t('addEmail.change')}
          </button>
        )}
      </form>
    </section>
  );
}
