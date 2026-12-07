import type { RefObject } from 'react';
import { LocationFields } from './LocationFields';
import type { ListingFormState } from './useListingFormState';
import type { FormErrors } from '../../utils/listingForm';
type ClearError = (...keys: Array<keyof FormErrors>) => void;

interface ListingLocationSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormState;
  clearError: ClearError;
}

export function ListingLocationSection({
  sectionRef,
  form,
  clearError,
}: ListingLocationSectionProps) {
  const {
    neighborhood,
    setNeighborhood,
    isOtherNeighborhood,
    setIsOtherNeighborhood,
    customNeighborhood,
    setCustomNeighborhood,
    meetingPoint,
    setMeetingPoint,
    meetingNote,
    setMeetingNote,
    errors,
  } = form;
  return (
    <section ref={sectionRef} className="space-y-4">
      <h2 className="gs-title text-[24px] text-foreground">Location</h2>
      <LocationFields
        neighborhood={neighborhood}
        isOtherSelected={isOtherNeighborhood}
        customNeighborhood={customNeighborhood}
        meetingPoint={meetingPoint}
        meetingNote={meetingNote}
        neighborhoodError={errors.neighborhood}
        meetingPointError={errors.meetingPoint}
        onSelectPresetNeighborhood={(presetName) => {
          setIsOtherNeighborhood(false);
          setNeighborhood(presetName);
          if (errors.neighborhood) {
            clearError('neighborhood');
          }
        }}
        onSelectOtherNeighborhood={() => {
          setIsOtherNeighborhood(true);
          setNeighborhood(customNeighborhood);
          if (errors.neighborhood) {
            clearError('neighborhood');
          }
        }}
        onChangeCustomNeighborhood={(val) => {
          setCustomNeighborhood(val);
          setNeighborhood(val);
          if (val.trim() && errors.neighborhood) {
            clearError('neighborhood');
          }
        }}
        onChangeMeetingPoint={(val) => {
          setMeetingPoint(val);
          if (val.trim() && errors.meetingPoint) {
            clearError('meetingPoint');
          }
        }}
        onChangeMeetingNote={setMeetingNote}
      />
    </section>
  );
}
