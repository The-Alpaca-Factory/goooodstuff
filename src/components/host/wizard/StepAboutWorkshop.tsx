import type { ReactNode } from 'react';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

const DESCRIPTION_MAX = 500;
const EARLY_BIRD_LINE_RE = /^Early bird:\s*\d{1,2}%\s*off$/i;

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
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.about.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.about.subtitle')}
        </p>
      </div>

      {importSlot && <div>{importSlot}</div>}

      <div className="space-y-4">
        <form.Field name="title">
          {(field) => {
            const error = fieldError(field.state.meta.errors);
            return (
              <div className="space-y-2">
                <label
                  htmlFor="wizard-workshop-title"
                  className="block text-[13px] font-semibold text-foreground"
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
                  className={`h-12 w-full rounded-xl border bg-card px-4 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
                    error
                      ? 'border-destructive focus:border-destructive'
                      : 'border-border focus:border-ink'
                  }`}
                />
                {error && (
                  <p
                    id="wizard-workshop-title-error"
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

        <form.Field name="description">
          {(field) => {
            const value = field.state.value;
            const error = fieldError(field.state.meta.errors);
            return (
              <div className="space-y-2">
                <label
                  htmlFor="wizard-workshop-description"
                  className="block text-[13px] font-semibold text-foreground"
                >
                  {t('wizard.about.descriptionLabel')}
                </label>
                <textarea
                  id="wizard-workshop-description"
                  rows={5}
                  value={value}
                  onChange={(e) => {
                    const next = e.target.value;
                    field.setValue(next, { dontValidate: true });
                    if (next.trim()) clearListingErrors(form, 'description');
                  }}
                  placeholder={t('wizard.about.descriptionPlaceholder')}
                  aria-invalid={Boolean(error)}
                  aria-describedby={
                    error ? 'wizard-workshop-description-error' : undefined
                  }
                  className={`w-full resize-none rounded-xl border bg-card px-4 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
                    error
                      ? 'border-destructive focus:border-destructive'
                      : 'border-border focus:border-ink'
                  }`}
                />
                <div className="flex items-center justify-between gap-2">
                  {error ? (
                    <p
                      id="wizard-workshop-description-error"
                      role="alert"
                      className="text-[12px] font-semibold text-destructive"
                    >
                      {error}
                    </p>
                  ) : (
                    <span />
                  )}
                  <p className="shrink-0 text-right text-[11px] font-medium text-muted-foreground">
                    {t('wizard.about.charCount', {
                      count: value.length,
                      max: DESCRIPTION_MAX,
                    })}
                  </p>
                </div>
              </div>
            );
          }}
        </form.Field>

        <form.Field name="goodToKnow">
          {(field) => {
            const notes = field.state.value;
            const preserved = notes.filter((line) =>
              EARLY_BIRD_LINE_RE.test(line.trim()),
            );
            const guestNotes = notes.filter(
              (line) => !EARLY_BIRD_LINE_RE.test(line.trim()),
            );
            const firstNote = guestNotes[0] ?? '';

            const handleNoteChange = (nextText: string) => {
              const rest = guestNotes.slice(1);
              const updated = nextText.trim()
                ? [nextText, ...rest, ...preserved]
                : [...rest, ...preserved];
              field.setValue(updated, { dontValidate: true });
            };

            return (
              <div className="space-y-2">
                <label
                  htmlFor="wizard-guest-notes"
                  className="block text-[13px] font-semibold text-foreground"
                >
                  {t('wizard.about.guestNotesLabel')}
                </label>
                <input
                  id="wizard-guest-notes"
                  type="text"
                  value={firstNote}
                  onChange={(e) => handleNoteChange(e.target.value)}
                  placeholder={t('wizard.about.guestNotesPlaceholder')}
                  className="h-12 w-full rounded-xl border border-border bg-card px-4 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
                />
              </div>
            );
          }}
        </form.Field>
      </div>
    </section>
  );
}
