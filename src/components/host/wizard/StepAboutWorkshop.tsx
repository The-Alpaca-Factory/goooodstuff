import type { ReactNode } from 'react';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

const DESCRIPTION_MAX = 1500;

export interface StepAboutWorkshopProps {
  form: ListingFormApi;
  importSlot?: ReactNode;
}

export function StepAboutWorkshop({
  form,
  importSlot,
}: StepAboutWorkshopProps) {
  const { t } = useHostListingTranslation();

  return (
    <section className="flex min-h-full flex-col gap-5">
      <div className="flex flex-col gap-1 rounded-[8px] bg-slate-50 p-3">
        <h2 className="gs-title text-[24px] leading-none text-foreground">
          {t('wizard.about.title')}
        </h2>
        <p className="text-[12px] leading-snug text-muted-foreground">
          {t('wizard.about.subtitle')}
        </p>
      </div>

      {importSlot && <div>{importSlot}</div>}

      <div className="flex flex-1 flex-col gap-4">
        <form.Field name="title">
          {(field) => {
            const error = fieldError(field.state.meta.errors);
            return (
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="wizard-workshop-title"
                  className="text-[14px] font-medium leading-[18px] text-foreground"
                >
                  {t('wizard.about.titleLabel')}
                </label>
                <input
                  id="wizard-workshop-title"
                  type="text"
                  value={field.state.value}
                  onChange={(e) => {
                    const next = e.target.value;
                    field.setValue(next, { dontValidate: true });
                    if (next.trim()) clearListingErrors(form, 'title');
                  }}
                  placeholder={t('wizard.about.titlePlaceholder')}
                  aria-invalid={Boolean(error)}
                  aria-describedby={
                    error ? 'wizard-workshop-title-error' : undefined
                  }
                  className={`h-12 w-full rounded-[16px] border bg-background px-4 text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none ${
                    error
                      ? 'border-destructive focus:border-destructive'
                      : 'border-border focus:border-ink'
                  }`}
                />
                {error && (
                  <p
                    id="wizard-workshop-title-error"
                    role="alert"
                    data-field-error
                    className="text-[12px] font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="description">
          {(field) => {
            const value = field.state.value;
            const error = fieldError(field.state.meta.errors);
            const overLimit = value.length > DESCRIPTION_MAX;
            return (
              <div className="flex flex-1 flex-col gap-1">
                <label
                  htmlFor="wizard-workshop-description"
                  className="text-[14px] font-medium leading-[18px] text-foreground"
                >
                  {t('wizard.about.descriptionLabel')}
                </label>
                <div
                  className={`flex min-h-[260px] flex-1 flex-col justify-between rounded-[16px] border bg-background px-4 py-3 transition-colors ${
                    error || overLimit
                      ? 'border-destructive focus-within:border-destructive'
                      : 'border-border focus-within:border-ink'
                  }`}
                >
                  <textarea
                    id="wizard-workshop-description"
                    maxLength={DESCRIPTION_MAX}
                    value={value}
                    onChange={(e) => {
                      const next = e.target.value;
                      field.setValue(next, { dontValidate: true });
                      if (next.trim()) clearListingErrors(form, 'description');
                    }}
                    placeholder={t('wizard.about.descriptionPlaceholder')}
                    aria-invalid={Boolean(error) || overLimit}
                    aria-describedby={
                      error ? 'wizard-workshop-description-error' : undefined
                    }
                    className="min-h-[200px] w-full flex-1 resize-none bg-transparent text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <p
                    className={`pt-2 text-right text-[12px] leading-[18px] tabular-nums ${
                      overLimit ? 'text-destructive' : 'text-muted-foreground'
                    }`}
                  >
                    {t('wizard.about.charCount', {
                      count: value.length,
                      max: DESCRIPTION_MAX.toLocaleString(),
                    })}
                  </p>
                </div>
                {error && (
                  <p
                    id="wizard-workshop-description-error"
                    role="alert"
                    data-field-error
                    className="text-[12px] font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>
      </div>
    </section>
  );
}
