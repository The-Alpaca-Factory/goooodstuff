import type { RefObject } from 'react';
import { SessionBuilder } from './SessionBuilder';
import type { ListingFormState } from './useListingFormState';
import type { FormErrors } from '../../utils/listingForm';
type ClearError = (...keys: Array<keyof FormErrors>) => void;

interface ListingScheduleSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormState;
  clearError: ClearError;
  bookedCountsBySessionTime: Record<string, number>;
}

export function ListingScheduleSection({
  sectionRef,
  form,
  clearError,
  bookedCountsBySessionTime,
}: ListingScheduleSectionProps) {
  const { sessionTimes, setSessionTimes, errors } = form;
  return (
    <section ref={sectionRef} className="space-y-3">
      <h2 className="gs-title text-[24px] text-foreground">
        Schedule &amp; sessions
      </h2>
      <SessionBuilder
        sessionTimes={sessionTimes}
        bookedCountsBySessionTime={bookedCountsBySessionTime}
        onChange={(next) => {
          setSessionTimes(next);
          const valid = Object.values(next).some((t) => t.length > 0);
          if (valid && errors.slots) {
            clearError('slots');
          }
        }}
        error={errors.slots}
      />
    </section>
  );
}
