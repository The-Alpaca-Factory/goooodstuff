import { useEffect, useRef, useState } from 'react';
import { useForm } from '@tanstack/react-form';
import type { AnyFormApi } from '@tanstack/react-form';
import type { StudioRow } from '../../lib/supabase';
import {
  buildListingFormValuesFromListing,
  buildNewListingFormValues,
  resolveNeighborhoodFields,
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
    // A field the Host typed in is never replaced; every other one follows the Studio
    const options = { dontUpdateMeta: true, dontValidate: true };
    const dirty = (
      name:
        | 'hostName'
        | 'hostBio'
        | 'neighborhood'
        | 'isOtherNeighborhood'
        | 'customNeighborhood',
    ) => form.getFieldMeta(name)?.isDirty;
    if (!dirty('hostName'))
      form.setFieldValue('hostName', activeStudio.name, options);
    if (!dirty('hostBio'))
      form.setFieldValue('hostBio', activeStudio.bio || '', options);
    const area = activeStudio.primary_neighborhood?.trim();
    if (
      area &&
      !dirty('neighborhood') &&
      !dirty('isOtherNeighborhood') &&
      !dirty('customNeighborhood')
    ) {
      const fields = resolveNeighborhoodFields(area);
      form.setFieldValue('neighborhood', fields.neighborhood, options);
      form.setFieldValue(
        'isOtherNeighborhood',
        fields.isOtherNeighborhood,
        options,
      );
      form.setFieldValue(
        'customNeighborhood',
        fields.customNeighborhood,
        options,
      );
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
