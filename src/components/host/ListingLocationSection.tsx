import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import type { StudioRow } from '../../lib/supabase';
import { hasStudioDefaultLocation } from '../../utils/listingForm';
import { getSafeGoogleMapsUrl } from '../../utils/studioProfile';
import { LocationFields } from './LocationFields';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';

interface ListingLocationSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  googleMapsInputRef: RefObject<HTMLInputElement | null>;
  form: ListingFormApi;
  activeStudio: StudioRow | null | undefined;
}

export function ListingLocationSection({
  sectionRef,
  googleMapsInputRef,
  form,
  activeStudio,
}: ListingLocationSectionProps) {
  const { t } = useHostListingTranslation();
  const useStudioLocation = useSelector(
    form.store,
    (state) => state.values.useStudioLocation,
  );
  const meetingNote = useSelector(
    form.store,
    (state) => state.values.meetingNote,
  );
  const saveAsStudioDefault = useSelector(
    form.store,
    (state) => state.values.saveLocationAsStudioDefault,
  );

  const studioHasDefault = hasStudioDefaultLocation(activeStudio);

  return (
    <section ref={sectionRef} className="space-y-3.5">
      <h2 className="gs-title text-[24px] text-foreground">
        {t('location.title')}
      </h2>
      <form.Field name="googleMapsUrl">
        {(mapsField) => (
          <LocationFields
            googleMapsInputRef={googleMapsInputRef}
            studioHasDefault={studioHasDefault}
            studioName={activeStudio?.name}
            studioNeighborhood={activeStudio?.primary_neighborhood}
            studioMeetingPoint={activeStudio?.default_meeting_point}
            studioGoogleMapsUrl={activeStudio?.default_google_maps_url}
            studioMeetingNote={activeStudio?.default_meeting_note}
            useStudioLocation={useStudioLocation}
            googleMapsUrl={mapsField.state.value}
            meetingNote={meetingNote}
            saveAsStudioDefault={saveAsStudioDefault}
            googleMapsUrlError={fieldError(mapsField.state.meta.errors)}
            onToggleUseStudioLocation={(useStudio) => {
              form.setFieldValue('useStudioLocation', useStudio);
              if (useStudio && studioHasDefault) {
                clearListingErrors(form, 'googleMapsUrl');
              }
            }}
            onChangeGoogleMapsUrl={(val) => {
              mapsField.setValue(val, { dontValidate: true });
              if (getSafeGoogleMapsUrl(val)) {
                clearListingErrors(form, 'googleMapsUrl');
              }
            }}
            onChangeMeetingNote={(val) =>
              form.setFieldValue('meetingNote', val)
            }
            onToggleSaveAsStudioDefault={(save) =>
              form.setFieldValue('saveLocationAsStudioDefault', save)
            }
          />
        )}
      </form.Field>
    </section>
  );
}
