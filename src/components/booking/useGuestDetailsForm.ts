import { useForm } from '@tanstack/react-form';
import {
  validateGuestDetails,
  type GuestDetailsValues,
} from '../../utils/guestDetails';
import { toFormErrors } from '../../utils/tanstackForm';

export function useGuestDetailsForm({
  defaultValues,
  onSubmit,
}: {
  defaultValues: GuestDetailsValues;
  onSubmit: (value: GuestDetailsValues) => Promise<void> | void;
}) {
  return useForm({
    defaultValues,
    validators: {
      onSubmit: ({ value }) => toFormErrors(validateGuestDetails(value)),
    },
    onSubmit: ({ value }) => onSubmit(value),
  });
}

export type GuestDetailsForm = ReturnType<typeof useGuestDetailsForm>;
