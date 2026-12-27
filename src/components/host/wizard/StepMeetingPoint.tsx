import { useSelector } from '@tanstack/react-form';
import { Check, ExternalLink, Link2, MapPin, Search } from 'lucide-react';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { VENUE_TBD_LABEL } from '../../../utils/listingForm';
import { getSafeGoogleMapsUrl } from '../../../utils/studioProfile';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

export interface StepMeetingPointProps {
  form: ListingFormApi;
}

export function StepMeetingPoint({ form }: StepMeetingPointProps) {
  const { t } = useHostListingTranslation();
  const venueFlexible = useSelector(form.store, (state) =>
    Boolean(state.values.venueFlexible),
  );
  const googleMapsUrl = useSelector(
    form.store,
    (state) => state.values.googleMapsUrl,
  );
  const meetingPoint = useSelector(
    form.store,
    (state) => state.values.meetingPoint,
  );

  const safeMapsUrl = getSafeGoogleMapsUrl(googleMapsUrl);

  const toggleFlexible = () => {
    const next = !venueFlexible;
    form.setFieldValue('venueFlexible', next, { dontValidate: true });
    if (next) {
      clearListingErrors(form, 'googleMapsUrl', 'meetingPoint');
    }
  };

  return (
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.meetingPoint.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.meetingPoint.subtitle')}
        </p>
      </div>

      {/* Keep fields mounted when flexible is checked so TanStack Form preserves values and errors */}
      <div hidden={venueFlexible} className="space-y-4">
        <form.Field name="meetingPoint">
          {(field) => {
            const error = fieldError(field.state.meta.errors);
            return (
              <div className="space-y-1.5">
                <label
                  htmlFor="wizard-meeting-point"
                  className="block text-[13px] font-semibold text-foreground"
                >
                  {t('wizard.meetingPoint.venueNameLabel')}
                </label>
                <div className="relative">
                  <input
                    id="wizard-meeting-point"
                    type="text"
                    value={field.state.value}
                    onChange={(e) => {
                      const next = e.target.value;
                      field.setValue(next, { dontValidate: true });
                      if (next.trim()) {
                        clearListingErrors(
                          form,
                          'meetingPoint',
                          'googleMapsUrl',
                        );
                      }
                    }}
                    placeholder={t('wizard.meetingPoint.venueNamePlaceholder')}
                    aria-invalid={Boolean(error)}
                    className={`h-12 w-full rounded-xl border bg-card pr-10 pl-4 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
                      error
                        ? 'border-destructive focus:border-destructive'
                        : 'border-border focus:border-ink'
                    }`}
                  />
                  <Search
                    size={16}
                    className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
                {error && (
                  <p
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

        <div className="relative overflow-hidden rounded-xl border border-border bg-secondary">
          <div className="flex h-36 flex-col items-center justify-center gap-2 bg-gradient-to-br from-secondary via-muted to-secondary/70 px-4 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-brand-foreground shadow-sm">
              <MapPin size={20} strokeWidth={2.2} aria-hidden="true" />
            </div>
            <p className="max-w-full truncate text-[13px] font-semibold text-foreground">
              {meetingPoint.trim() || t('wizard.meetingPoint.venueNameLabel')}
            </p>
            {safeMapsUrl && (
              <a
                href={safeMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-card px-3 py-1 text-[11px] font-bold text-success-foreground shadow-xs transition hover:opacity-85"
              >
                <span>{t('summary.mapsAdded')}</span>
                <ExternalLink size={11} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <form.Field name="googleMapsUrl">
          {(field) => {
            const error = fieldError(field.state.meta.errors);
            return (
              <div className="space-y-1.5">
                <label
                  htmlFor="wizard-google-maps-url"
                  className="block text-[13px] font-semibold text-foreground"
                >
                  {t('wizard.meetingPoint.mapsLinkLabel')}
                </label>
                <div className="relative">
                  <Link2
                    size={16}
                    className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <input
                    id="wizard-google-maps-url"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    value={field.state.value}
                    onChange={(e) => {
                      const next = e.target.value;
                      field.setValue(next, { dontValidate: true });
                      form.setFieldValue('useStudioLocation', false, {
                        dontValidate: true,
                      });
                      if (getSafeGoogleMapsUrl(next)) {
                        clearListingErrors(form, 'googleMapsUrl');
                      }
                    }}
                    placeholder={t('wizard.meetingPoint.mapsLinkPlaceholder')}
                    aria-invalid={Boolean(error)}
                    aria-describedby={
                      error
                        ? 'wizard-google-maps-error'
                        : 'wizard-google-maps-hint'
                    }
                    className={`h-12 w-full rounded-xl border bg-card pr-4 pl-10 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none ${
                      error
                        ? 'border-destructive focus:border-destructive'
                        : 'border-border focus:border-ink'
                    }`}
                  />
                </div>
                {error ? (
                  <p
                    id="wizard-google-maps-error"
                    role="alert"
                    className="text-[12px] font-semibold text-destructive"
                  >
                    {error}
                  </p>
                ) : (
                  <p
                    id="wizard-google-maps-hint"
                    className="text-[12px] text-muted-foreground"
                  >
                    {t('wizard.meetingPoint.mapsLinkHint')}
                  </p>
                )}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="meetingNote">
          {(field) => (
            <div className="space-y-1.5">
              <label
                htmlFor="wizard-meeting-note"
                className="block text-[13px] font-semibold text-foreground"
              >
                {t('wizard.meetingPoint.addressLabel')}
              </label>
              <input
                id="wizard-meeting-note"
                type="text"
                value={field.state.value}
                onChange={(e) =>
                  field.setValue(e.target.value, { dontValidate: true })
                }
                placeholder={t('wizard.meetingPoint.addressPlaceholder')}
                className="h-12 w-full rounded-xl border border-border bg-card px-4 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
              />
            </div>
          )}
        </form.Field>
      </div>

      <button
        type="button"
        role="checkbox"
        aria-checked={venueFlexible}
        onClick={toggleFlexible}
        className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left"
      >
        <span
          aria-hidden="true"
          className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border-[1.5px] transition ${
            venueFlexible
              ? 'border-brand bg-brand text-brand-foreground'
              : 'border-muted-foreground/50 bg-card'
          }`}
        >
          {venueFlexible && <Check size={14} strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-foreground">
            {t('wizard.meetingPoint.flexibleToggle')}
          </span>
          <span className="block text-[12px] text-muted-foreground">
            {t('wizard.meetingPoint.flexibleHint')}
          </span>
        </span>
      </button>

      {venueFlexible && (
        <div className="rounded-xl border border-border bg-secondary px-4 py-3.5">
          <p className="text-[13px] font-semibold text-foreground">
            {VENUE_TBD_LABEL}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            {t('wizard.meetingPoint.flexibleHint')}
          </p>
        </div>
      )}
    </section>
  );
}
