import type { RefObject } from 'react';
import { SessionBuilder } from './SessionBuilder';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingScheduleSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  bookedCountsBySessionTime: Record<string, number>;
}

export function ListingScheduleSection({
  sectionRef,
  form,
  bookedCountsBySessionTime,
}: ListingScheduleSectionProps) {
  return (
    <section ref={sectionRef} className="space-y-3">
      <h2 className="gs-title text-[24px] text-foreground">
        Schedule &amp; sessions
      </h2>
      <form.Field name="sessionTimes">
        {(field) => (
          <SessionBuilder
            sessionTimes={field.state.value}
            bookedCountsBySessionTime={bookedCountsBySessionTime}
            onChange={(next) => {
              field.setValue(next, { dontValidate: true });
              if (Object.values(next).some((t) => t.length > 0)) {
                clearListingErrors(form, 'sessionTimes');
              }
            }}
            error={fieldError(field.state.meta.errors)}
          />
        )}
      </form.Field>
    </section>
  );
}
