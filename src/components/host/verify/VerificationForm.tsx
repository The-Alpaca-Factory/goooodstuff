import type { FormEvent } from 'react';
import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from '@tanstack/react-form';
import { AlertCircle, Loader2, ShieldAlert } from 'lucide-react';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';

export interface VerificationFormValues {
  contact: string;
  verificationLink: string;
  verificationNote: string;
}

type Sync = FormValidateOrFn<VerificationFormValues> | undefined;
type Async = FormAsyncValidateOrFn<VerificationFormValues> | undefined;
type VerificationFormApi = ReactFormExtendedApi<
  VerificationFormValues,
  Sync,
  Sync,
  Async,
  Sync,
  Async,
  Sync,
  Async,
  Sync,
  Async,
  Async,
  unknown
>;

export function VerificationForm({
  isResubmission,
  rejectionNote,
  form,
  submitError,
  submitting,
  onLinkChange,
  onSubmit,
}: {
  isResubmission: boolean;
  rejectionNote: string | null;
  form: VerificationFormApi;
  submitError: string | null;
  submitting: boolean;
  onLinkChange: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const { t } = useHostStudioTranslation();
  return (
    <section aria-label={t('verify.formLabel')} className="space-y-4">
      {isResubmission && (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] leading-relaxed text-foreground"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert
              size={17}
              className="mt-0.5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-destructive">
                {t('verify.needsUpdates')}
              </p>
              <p className="mt-1 text-foreground/90">
                {rejectionNote?.trim() || t('verify.needsUpdatesBody')}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-3xl border border-border bg-secondary/45 p-4">
        <h2 className="gs-title text-[25px] leading-tight text-foreground">
          {isResubmission
            ? t('verify.resubmitTitle')
            : t('verify.getVerifiedTitle')}
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {t('verify.intro')}
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="verify-contact"
              className="block text-[12.5px] font-bold text-foreground"
            >
              {t('verify.contact')}
            </label>
            <form.Field name="contact">
              {(field) => (
                <input
                  id="verify-contact"
                  type="text"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={t('verify.contactPlaceholder')}
                  autoComplete="tel"
                  className="mt-1.5 h-12 w-full rounded-2xl border border-border bg-white px-4 text-[14px] text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                />
              )}
            </form.Field>
            <p className="mt-1 text-[11.5px] text-muted-foreground">
              {t('verify.contactHint')}
            </p>
          </div>

          <div>
            <label
              htmlFor="verify-link"
              className="block text-[12.5px] font-bold text-foreground"
            >
              {t('verify.link')} <span className="text-destructive">*</span>
            </label>
            <form.Field name="verificationLink">
              {(field) => (
                <input
                  id="verify-link"
                  type="url"
                  inputMode="url"
                  required
                  value={field.state.value}
                  onChange={(e) => {
                    field.handleChange(e.target.value);
                    onLinkChange();
                  }}
                  placeholder="https://instagram.com/yourstudio"
                  className="mt-1.5 h-12 w-full rounded-2xl border border-border bg-white px-4 text-[14px] text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                />
              )}
            </form.Field>
            <p className="mt-1 text-[11.5px] text-muted-foreground">
              {t('verify.linkHint')}
            </p>
          </div>

          <div>
            <label
              htmlFor="verify-note"
              className="block text-[12.5px] font-bold text-foreground"
            >
              {t('verify.note')}
            </label>
            <form.Field name="verificationNote">
              {(field) => (
                <textarea
                  id="verify-note"
                  rows={3}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder={t('verify.notePlaceholder')}
                  className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-white px-4 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                />
              )}
            </form.Field>
          </div>

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[12.5px] font-medium text-destructive"
            >
              <AlertCircle
                size={15}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span>{submitError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="gs-btn w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
          >
            {submitting ? (
              <>
                <Loader2
                  size={17}
                  className="animate-spin"
                  aria-hidden="true"
                />
                <span>{t('verify.submitting')}</span>
              </>
            ) : (
              <span>
                {isResubmission ? t('verify.resubmit') : t('verify.submit')}
              </span>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
