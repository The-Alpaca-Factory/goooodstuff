import { useEffect, useRef, useState } from 'react';
import { useForm } from '@tanstack/react-form';
import type { AnyFormApi } from '@tanstack/react-form';
import type { StudioRow } from '../../lib/supabase';
import {
  buildListingFormValuesFromListing,
  buildNewListingFormValues,
  toListingFieldErrors,
  validateListingForm,
  type ListingErrorField,
  type ListingFormFields,
  type resolveListingFormDefaults,
} from '../../utils/listingForm';
import { clearSubmitErrors, toFormErrors } from '../../utils/tanstackForm';
import type { Listing, ListingStatus } from '../../types';

interface UseListingFormArgs {
  existingListing: Listing | undefined;
  isEditMode: boolean;
  activeStudio: StudioRow | null | undefined;
  defaults: ReturnType<typeof resolveListingFormDefaults>;
  setSubmitError: (value: string | null) => void;
  onSubmit: (values: ListingFormFields, targetStatus: ListingStatus) => unknown;
  onSubmitInvalid: (
    values: ListingFormFields,
    targetStatus: ListingStatus,
  ) => void;
}

export function useListingForm({
  existingListing,
  isEditMode,
  activeStudio,
  defaults,
  setSubmitError,
  onSubmit,
  onSubmitInvalid,
}: UseListingFormArgs) {
  // The validator gets no submit meta, so it reads the target status from here
  const targetStatusRef = useRef<ListingStatus>('paused');
  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState(() => buildNewListingFormValues(defaults));

  const form = useForm({
    defaultValues,
    onSubmitMeta: { targetStatus: 'paused' } as { targetStatus: ListingStatus },
    validators: {
      onSubmit: ({ value }) =>
        toFormErrors(
          toListingFieldErrors(
            validateListingForm(value, targetStatusRef.current),
          ),
        ),
    },
    onSubmitInvalid: ({ value, meta }) =>
      onSubmitInvalid(value, meta.targetStatus),
    onSubmit: ({ value, meta }) => onSubmit(value, meta.targetStatus),
  });

  const submitAs = async (targetStatus: ListingStatus) => {
    targetStatusRef.current = targetStatus;
    clearSubmitErrors(form);
    await form.handleSubmit({ targetStatus });
  };

  useEffect(() => {
    if (isEditMode || !activeStudio) return;
    const hostName = form.getFieldValue('hostName');
    // A field the Host typed in is never replaced
    const nameDirty = form.getFieldMeta('hostName')?.isDirty;
    const bioDirty = form.getFieldMeta('hostBio')?.isDirty;
    if (!nameDirty && (hostName === 'Panisara Studio' || !hostName.trim())) {
      form.setFieldValue('hostName', activeStudio.name, {
        dontUpdateMeta: true,
      });
    }
    if (!bioDirty && !form.getFieldValue('hostBio')) {
      form.setFieldValue('hostBio', activeStudio.bio || '', {
        dontUpdateMeta: true,
      });
    }
  }, [form, isEditMode, activeStudio]);

  // Fills once per opened Listing: a later read has a new object but must not replace what the Host typed
  const filledListingId = useRef<string | null>(null);
  const existingListingRef = useRef(existingListing);
  existingListingRef.current = existingListing;
  const existingKey = existingListing
    ? (existingListing.id ?? existingListing.slug)
    : null;
  useEffect(() => {
    const listing = existingListingRef.current;
    if (!isEditMode || !listing) {
      filledListingId.current = null;
      return;
    }
    const key = listing.id ?? listing.slug;
    if (filledListingId.current === key) return;
    filledListingId.current = key;
    form.reset(buildListingFormValuesFromListing(listing), {
      keepDefaultValues: true,
    });
    setSubmitError(null);
  }, [form, isEditMode, existingKey, setSubmitError]);

  return { form, submitAs };
}

export type ListingFormApi = ReturnType<typeof useListingForm>['form'];

// Clears only the errors the old screen cleared: the library would clear a field's own error on any change
export function clearListingErrors(
  form: AnyFormApi,
  ...names: ListingErrorField[]
): void {
  for (const name of names) {
    if (!form.getFieldMeta(name)?.errorMap.onSubmit) continue;
    form.setFieldMeta(name, (prev) => ({
      ...prev,
      errorMap: { ...prev.errorMap, onSubmit: undefined },
    }));
  }
}

export function fieldError(errors: unknown[]): string | undefined {
  const first = errors[0];
  return typeof first === 'string' ? first : undefined;
}
