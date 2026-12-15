import type { AnyFormApi } from '@tanstack/react-form';

export function toFormErrors<TErrors extends object>(
  errors: TErrors,
): { fields: TErrors } | undefined {
  return Object.values(errors).some(Boolean) ? { fields: errors } : undefined;
}

// TanStack clears a form-level submit error only when that field changes, and any error left over blocks the next submit.
export function clearSubmitErrors(form: AnyFormApi): void {
  for (const name of Object.keys(form.state.fieldMeta)) {
    form.setFieldMeta(name, (prev) => ({
      ...prev,
      errorMap: { ...prev.errorMap, onSubmit: undefined },
    }));
  }
}
