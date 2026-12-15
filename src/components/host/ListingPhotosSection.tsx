import type { RefObject } from 'react';
import { CoverPhotoPicker } from './CoverPhotoPicker';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';

interface ListingPhotosSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
}

export function ListingPhotosSection({
  sectionRef,
  form,
}: ListingPhotosSectionProps) {
  return (
    <section ref={sectionRef} className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="gs-title text-[24px] text-foreground">Cover photos</h2>
        <span className="text-[11px] font-semibold text-muted-foreground">
          1–3 photos
        </span>
      </div>
      <form.Field name="images">
        {(field) => (
          <CoverPhotoPicker
            images={field.state.value}
            onChange={(next) => {
              field.setValue(next, { dontValidate: true });
              if (next.length > 0) clearListingErrors(form, 'images');
            }}
            error={fieldError(field.state.meta.errors)}
          />
        )}
      </form.Field>
    </section>
  );
}
