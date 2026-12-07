import type { RefObject } from 'react';
import { CoverPhotoPicker } from './CoverPhotoPicker';
import type { ListingFormState } from './useListingFormState';
import type { FormErrors } from '../../utils/listingForm';
type ClearError = (...keys: Array<keyof FormErrors>) => void;

interface ListingPhotosSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormState;
  clearError: ClearError;
}

export function ListingPhotosSection({
  sectionRef,
  form,
  clearError,
}: ListingPhotosSectionProps) {
  const { images, setImages, errors } = form;
  return (
    <section ref={sectionRef} className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="gs-title text-[24px] text-foreground">
          Cover photos
        </h2>
        <span className="text-[11px] font-semibold text-muted-foreground">
          1–3 photos
        </span>
      </div>
      <CoverPhotoPicker
        images={images}
        onChange={(next) => {
          setImages(next);
          if (next.length > 0 && errors.images) {
            clearError('images');
          }
        }}
        error={errors.images}
      />
    </section>
  );
}
