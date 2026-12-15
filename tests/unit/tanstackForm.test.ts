import { FieldApi, FormApi } from '@tanstack/react-form';
import { describe, expect, it, vi } from 'vitest';
import { clearSubmitErrors, toFormErrors } from '../../src/utils/tanstackForm';

describe('toFormErrors', () => {
  it('returns undefined when no field has an error', () => {
    expect(toFormErrors({})).toBeUndefined();
    expect(toFormErrors({ name: undefined })).toBeUndefined();
  });

  it('returns the errors by field', () => {
    expect(toFormErrors({ name: 'Required' })).toEqual({
      fields: { name: 'Required' },
    });
  });
});

describe('clearSubmitErrors', () => {
  function setup() {
    const onSubmit = vi.fn();
    const form = new FormApi({
      defaultValues: { price: '900', qr: '' },
      validators: {
        onSubmit: ({ value }) =>
          toFormErrors({
            qr: value.price !== '0' && !value.qr ? 'Upload a QR' : undefined,
          }),
      },
      onSubmit,
    });
    form.mount();
    const price = new FieldApi({ form, name: 'price' });
    const qr = new FieldApi({ form, name: 'qr' });
    price.mount();
    qr.mount();
    return { form, price, qr, onSubmit };
  }

  it('lets a submit pass once the field with the old error is no longer required', async () => {
    const { form, price, qr, onSubmit } = setup();
    await form.handleSubmit();
    expect(qr.state.meta.errors).toEqual(['Upload a QR']);

    price.handleChange('0');
    clearSubmitErrors(form);
    expect(qr.state.meta.errors).toEqual([]);
    await form.handleSubmit();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('is still needed: without it the old error blocks the submit', async () => {
    const { form, price, onSubmit } = setup();
    await form.handleSubmit();
    price.handleChange('0');
    await form.handleSubmit();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
