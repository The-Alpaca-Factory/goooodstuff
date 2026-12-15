import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { LocationFields } from './LocationFields';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingLocationSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
}

export function ListingLocationSection({
  sectionRef,
  form,
}: ListingLocationSectionProps) {
  const isOtherNeighborhood = useSelector(
    form.store,
    (state) => state.values.isOtherNeighborhood,
  );
  const customNeighborhood = useSelector(
    form.store,
    (state) => state.values.customNeighborhood,
  );
  const meetingNote = useSelector(
    form.store,
    (state) => state.values.meetingNote,
  );
  return (
    <section ref={sectionRef} className="space-y-4">
      <h2 className="gs-title text-[24px] text-foreground">Location</h2>
      <form.Field name="neighborhood">
        {(area) => (
          <form.Field name="meetingPoint">
            {(point) => (
              <LocationFields
                neighborhood={area.state.value}
                isOtherSelected={isOtherNeighborhood}
                customNeighborhood={customNeighborhood}
                meetingPoint={point.state.value}
                meetingNote={meetingNote}
                neighborhoodError={fieldError(area.state.meta.errors)}
                meetingPointError={fieldError(point.state.meta.errors)}
                onSelectPresetNeighborhood={(presetName) => {
                  form.setFieldValue('isOtherNeighborhood', false);
                  area.setValue(presetName, { dontValidate: true });
                  clearListingErrors(form, 'neighborhood');
                }}
                onSelectOtherNeighborhood={() => {
                  form.setFieldValue('isOtherNeighborhood', true);
                  area.setValue(customNeighborhood, { dontValidate: true });
                  clearListingErrors(form, 'neighborhood');
                }}
                onChangeCustomNeighborhood={(val) => {
                  form.setFieldValue('customNeighborhood', val);
                  area.setValue(val, { dontValidate: true });
                  if (val.trim()) clearListingErrors(form, 'neighborhood');
                }}
                onChangeMeetingPoint={(val) => {
                  point.setValue(val, { dontValidate: true });
                  if (val.trim()) clearListingErrors(form, 'meetingPoint');
                }}
                onChangeMeetingNote={(val) =>
                  form.setFieldValue('meetingNote', val)
                }
              />
            )}
          </form.Field>
        )}
      </form.Field>
    </section>
  );
}
