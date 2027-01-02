import { useSelector } from '@tanstack/react-form';
import { Check, MapPin } from 'lucide-react';
import { useFeatureFlag } from '../../../hooks/useFeatureFlag';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';
import { VenuePinFields } from './VenuePinFields';

const MAX_DIRECTIONS_LENGTH = 300;

export interface StepMeetingPointProps {
  form: ListingFormApi;
}

export function StepMeetingPoint({ form }: StepMeetingPointProps) {
  const { t } = useHostListingTranslation();
  const venuePinEnabled = useFeatureFlag('venue-pin');
  const venueFlexible = useSelector(form.store, (state) =>
    Boolean(state.values.venueFlexible),
  );

  const toggleFlexible = () => {
    const next = !venueFlexible;
    form.setFieldValue('venueFlexible', next, { dontValidate: true });
    if (next) {
      clearListingErrors(form, 'googleMapsUrl', 'meetingPoint');
    }
  };

  return (
    <section className="space-y-5">
      <div className="rounded-[8px] bg-slate-50 p-3">
        <h2 className="gs-title text-[24px] leading-none text-foreground">
          {t('wizard.meetingPoint.title')}
        </h2>
      </div>

      <div className={venueFlexible ? 'space-y-3.5' : 'space-y-5'}>
        {/* Keep fields mounted when flexible is checked so TanStack Form preserves values and errors */}
        <div hidden={venueFlexible} className="space-y-5">
          {venuePinEnabled ? (
            <VenuePinFields form={form} />
          ) : (
            <form.Field name="meetingPoint">
              {(field) => {
                const error = fieldError(field.state.meta.errors);
                return (
                  <div className="space-y-1">
                    <label
                      htmlFor="wizard-meeting-point"
                      className="block text-[14px] font-medium leading-[18px] text-foreground"
                    >
                      {t('wizard.meetingPoint.addressInputLabel')}
                    </label>
                    <div
                      className={`flex h-12 w-full items-center gap-2 rounded-[16px] border bg-background px-4 transition-colors ${
                        error
                          ? 'border-destructive focus-within:border-destructive'
                          : 'border-border focus-within:border-ink'
                      }`}
                    >
                      <MapPin
                        size={20}
                        className="shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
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
                        placeholder={t(
                          'wizard.meetingPoint.addressInputPlaceholder',
                        )}
                        aria-invalid={Boolean(error)}
                        className="min-w-0 flex-1 bg-transparent text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none"
                      />
                    </div>
                    {error && (
                      <p
                        role="alert"
                        data-field-error
                        className="text-[12px] font-semibold text-destructive"
                      >
                        {error}
                      </p>
                    )}
                  </div>
                );
              }}
            </form.Field>
          )}

          <form.Field name="meetingNote">
            {(field) => (
              <div className="space-y-1">
                <label
                  htmlFor="wizard-meeting-note"
                  className="block text-[14px] font-medium leading-[18px] text-foreground"
                >
                  {t('wizard.meetingPoint.directionsLabel')}
                </label>
                <div className="flex min-h-[120px] w-full flex-col justify-between gap-2 rounded-[16px] border border-border bg-background px-4 py-3 transition-colors focus-within:border-ink">
                  <textarea
                    id="wizard-meeting-note"
                    rows={3}
                    maxLength={MAX_DIRECTIONS_LENGTH}
                    value={field.state.value}
                    onChange={(e) =>
                      field.setValue(
                        e.target.value.slice(0, MAX_DIRECTIONS_LENGTH),
                        { dontValidate: true },
                      )
                    }
                    placeholder={t('wizard.meetingPoint.directionsPlaceholder')}
                    className="w-full flex-1 resize-none bg-transparent text-[14px] leading-[21px] text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  <p className="w-full text-right text-[12px] leading-[18px] text-muted-foreground">
                    {field.state.value.length}/{MAX_DIRECTIONS_LENGTH}
                  </p>
                </div>
              </div>
            )}
          </form.Field>
        </div>

        <div className={venueFlexible ? 'space-y-3.5' : 'space-y-2'}>
          {!venueFlexible && <div className="h-px w-full bg-border" />}

          <button
            type="button"
            role="checkbox"
            aria-checked={venueFlexible}
            onClick={toggleFlexible}
            className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left"
          >
            <span
              aria-hidden="true"
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] transition-colors ${
                venueFlexible
                  ? 'border-2 border-success-foreground bg-emerald-50 text-success-foreground'
                  : 'border-[1.5px] border-muted-foreground bg-card'
              }`}
            >
              {venueFlexible && <Check size={14} strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="block text-[14px] font-medium leading-[18px] text-foreground">
                {t('wizard.meetingPoint.flexibleToggle')}
              </span>
              <span className="block text-[14px] leading-[21px] text-muted-foreground">
                {t('wizard.meetingPoint.flexibleSublabel')}
              </span>
            </span>
          </button>

          {venueFlexible && (
            <div className="space-y-1 rounded-[12px] border border-slate-300 bg-slate-50 px-4 py-3.5">
              <p className="text-[14px] font-medium leading-[18px] text-foreground">
                {t('wizard.meetingPoint.tbdCardTitle')}
              </p>
              <p className="text-[14px] leading-[21px] text-muted-foreground">
                {t('wizard.meetingPoint.tbdCardBody')}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
