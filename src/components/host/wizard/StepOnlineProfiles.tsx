import { Link2, Plus, X } from 'lucide-react';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

export interface StepOnlineProfilesProps {
  form: ListingFormApi;
}

export function StepOnlineProfiles({ form }: StepOnlineProfilesProps) {
  const { t } = useHostListingTranslation();

  return (
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.onlineProfiles.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.onlineProfiles.subtitle')}
        </p>
      </div>

      <form.Field name="onlineProfiles">
        {(field) => {
          const rawProfiles = field.state.value ?? [];
          const rows = rawProfiles.length > 0 ? rawProfiles : [''];
          const error = fieldError(field.state.meta.errors);

          const updateRow = (index: number, nextValue: string) => {
            const next = [...rows];
            next[index] = nextValue;
            field.setValue(next, { dontValidate: true });
            clearListingErrors(form, 'onlineProfiles');
          };

          const addRow = () => {
            field.setValue([...rows, ''], { dontValidate: true });
          };

          const removeRow = (index: number) => {
            if (rows.length <= 1) {
              field.setValue([''], { dontValidate: true });
            } else {
              field.setValue(
                rows.filter((_, i) => i !== index),
                { dontValidate: true },
              );
            }
            clearListingErrors(form, 'onlineProfiles');
          };

          return (
            <div className="space-y-3">
              {rows.map((link, idx) => (
                <div key={idx} className="space-y-1.5">
                  <label
                    htmlFor={`wizard-online-profile-${idx}`}
                    className="block text-[13px] font-semibold text-foreground"
                  >
                    {t('wizard.onlineProfiles.label', { number: idx + 1 })}
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative min-w-0 flex-1">
                      <Link2
                        size={16}
                        className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        id={`wizard-online-profile-${idx}`}
                        type="url"
                        inputMode="url"
                        autoComplete="url"
                        value={link}
                        onChange={(e) => updateRow(idx, e.target.value)}
                        placeholder={t('wizard.onlineProfiles.placeholder')}
                        aria-invalid={Boolean(error)}
                        className={`h-12 w-full rounded-xl border bg-card pr-4 pl-10 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
                          error
                            ? 'border-destructive focus:border-destructive'
                            : 'border-border focus:border-ink'
                        }`}
                      />
                    </div>
                    {(rows.length > 1 || link.trim().length > 0) && (
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        aria-label={t('wizard.onlineProfiles.remove')}
                        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive active:scale-95"
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {error && (
                <p
                  role="alert"
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}

              <button
                type="button"
                onClick={addRow}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] font-bold text-success-foreground transition hover:opacity-80"
              >
                <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
                {t('wizard.onlineProfiles.addAnother')}
              </button>

              <p className="text-[12px] text-muted-foreground">
                {t('wizard.onlineProfiles.skipHint')}
              </p>
            </div>
          );
        }}
      </form.Field>
    </section>
  );
}
