import type { FormEvent } from 'react';
import type {
  FormAsyncValidateOrFn,
  FormValidateOrFn,
  ReactFormExtendedApi,
} from '@tanstack/react-form';
import { AlertCircle, Loader2, ShieldAlert } from 'lucide-react';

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
  return (
    <section aria-label="Studio verification form" className="space-y-4">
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
                Verification needs updates
              </p>
              <p className="mt-1 text-foreground/90">
                {rejectionNote?.trim() ||
                  'Please review your Studio link and details, then submit again.'}
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-3xl border border-border bg-secondary/45 p-4">
        <h2 className="gs-title text-[25px] leading-tight text-foreground">
          {isResubmission
            ? 'Update & resubmit for verification'
            : 'Get verified to host paid workshops'}
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          Free (฿0) workshops are already unlocked. Share your active Studio
          social page, website, or Google Maps link for one-time approval to
          publish paid workshops.
        </p>

        <form onSubmit={onSubmit} noValidate className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="verify-contact"
              className="block text-[12.5px] font-bold text-foreground"
            >
              Phone number or LINE ID
            </label>
            <form.Field name="contact">
              {(field) => (
                <input
                  id="verify-contact"
                  type="text"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder="e.g. 081-234-5678 or @yourstudio"
                  autoComplete="tel"
                  className="mt-1.5 h-12 w-full rounded-2xl border border-border bg-white px-4 text-[14px] text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                />
              )}
            </form.Field>
            <p className="mt-1 text-[11.5px] text-muted-foreground">
              Optional if already on your profile. Used only if our team needs
              to confirm Studio details.
            </p>
          </div>

          <div>
            <label
              htmlFor="verify-link"
              className="block text-[12.5px] font-bold text-foreground"
            >
              Studio link <span className="text-destructive">*</span>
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
              Instagram, Facebook, website, or Google Maps URL starting with
              http:// or https://
            </p>
          </div>

          <div>
            <label
              htmlFor="verify-note"
              className="block text-[12.5px] font-bold text-foreground"
            >
              Note for reviewers (optional)
            </label>
            <form.Field name="verificationNote">
              {(field) => (
                <textarea
                  id="verify-note"
                  rows={3}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder="Share anything helpful, such as your teaching background, studio landmark, or website details..."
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
                <span>SUBMITTING...</span>
              </>
            ) : (
              <span>
                {isResubmission
                  ? 'RESUBMIT FOR VERIFICATION'
                  : 'SUBMIT FOR VERIFICATION'}
              </span>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
