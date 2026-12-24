import type { RefObject } from 'react';
import { useSelector } from '@tanstack/react-form';
import { MAX_LISTING_PHOTOS } from '../../utils/imageResize';
import { CoverPhotoPicker } from './CoverPhotoPicker';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from './useListingForm';
import type { StartUpload } from './useUploadTracker';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';

interface ListingPhotosSectionProps {
  sectionRef: RefObject<HTMLElement | null>;
  form: ListingFormApi;
  onUploadStart: StartUpload;
  isSaving: boolean;
}

export function ListingPhotosSection({
  sectionRef,
  form,
  onUploadStart,
  isSaving,
}: ListingPhotosSectionProps) {
  const { t } = useHostListingTranslation();
  const count = useSelector(form.store, (state) => state.values.images.length);
  return (
    <section ref={sectionRef} className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('photos.title')}
        </h2>
        <span className="text-[11px] font-semibold text-muted-foreground">
          {t('photos.count', { count, max: MAX_LISTING_PHOTOS })}
        </span>
      </div>
      <form.Field name="images">
        {(field) => (
          <CoverPhotoPicker
            images={field.state.value}
            onChange={(update) => {
              field.setValue(update, { dontValidate: true });
              if (form.getFieldValue('images').length > 0) {
                clearListingErrors(form, 'images');
              }
            }}
            onUploadStart={onUploadStart}
            isSaving={isSaving}
            error={fieldError(field.state.meta.errors)}
          />
        )}
      </form.Field>
    </section>
  );
}
