import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

const HOST_BIO_MAX = 300;

export interface StepHostInfoProps {
  form: ListingFormApi;
}

export function StepHostInfo({ form }: StepHostInfoProps) {
  const { t } = useHostListingTranslation();

  return (
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.hostInfo.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.hostInfo.subtitle')}
        </p>
      </div>

      <div className="space-y-4">
        <form.Field name="hostName">
          {(field) => {
            const value = field.state.value ?? '';
            const error = fieldError(field.state.meta.errors);
            return (
              <div className="space-y-2">
                <label
                  htmlFor="wizard-host-name"
                  className="block text-[13px] font-semibold text-foreground"
                >
                  {t('wizard.hostInfo.nameLabel')}
                </label>
                <input
                  id="wizard-host-name"
                  type="text"
                  autoComplete="organization"
                  value={value}
                  onChange={(e) => {
                    const next = e.target.value;
                    field.setValue(next, { dontValidate: true });
                    if (next.trim()) clearListingErrors(form, 'hostName');
                  }}
                  placeholder={t('wizard.hostInfo.namePlaceholder')}
                  aria-invalid={Boolean(error)}
                  aria-describedby={
                    error ? 'wizard-host-name-error' : undefined
                  }
                  className={`h-12 w-full rounded-xl border bg-card px-4 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
                    error
                      ? 'border-destructive focus:border-destructive'
                      : 'border-border focus:border-ink'
                  }`}
                />
                {error && (
                  <p
                    id="wizard-host-name-error"
                    role="alert"
                    className="text-[12px] font-semibold text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="hostBio">
          {(field) => {
            const value = field.state.value ?? '';
            return (
              <div className="space-y-2">
                <label
                  htmlFor="wizard-host-bio"
                  className="block text-[13px] font-semibold text-foreground"
                >
                  {t('wizard.hostInfo.bioLabel')}
                </label>
                <textarea
                  id="wizard-host-bio"
                  rows={5}
                  maxLength={HOST_BIO_MAX}
                  value={value}
                  onChange={(e) =>
                    field.setValue(e.target.value, { dontValidate: true })
                  }
                  placeholder={t('wizard.hostInfo.bioPlaceholder')}
                  className="w-full resize-none rounded-xl border border-border bg-card px-4 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
                />
                <p className="text-right text-[11px] font-medium text-muted-foreground">
                  {t('wizard.hostInfo.bioCount', {
                    count: value.length,
                    max: HOST_BIO_MAX,
                  })}
                </p>
              </div>
            );
          }}
        </form.Field>
      </div>
    </section>
  );
}
