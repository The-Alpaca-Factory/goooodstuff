import { describe, expect, it } from 'vitest';
import {
  formatPaymentMethodLabel,
  normalizePaymentMethod,
} from '../../src/utils/payment';

describe('normalizePaymentMethod', () => {
  it('keeps current methods and legacy card', () => {
    expect(normalizePaymentMethod('promptpay')).toBe('promptpay');
    expect(normalizePaymentMethod('free')).toBe('free');
    expect(normalizePaymentMethod('walk_in')).toBe('walk_in');
    expect(normalizePaymentMethod('card')).toBe('card');
  });

  it('maps legacy and unknown values to promptpay', () => {
    expect(normalizePaymentMethod('apple-pay')).toBe('promptpay');
    expect(normalizePaymentMethod('paypal')).toBe('promptpay');
    expect(normalizePaymentMethod(undefined)).toBe('promptpay');
    expect(normalizePaymentMethod(null)).toBe('promptpay');
    expect(normalizePaymentMethod(42)).toBe('promptpay');
  });
});

describe('formatPaymentMethodLabel', () => {
  it('labels current methods', () => {
    expect(formatPaymentMethodLabel('promptpay')).toBe('PromptPay');
    expect(formatPaymentMethodLabel('free')).toBe('Free booking');
    expect(formatPaymentMethodLabel('walk_in')).toBe('Walk-in Guest');
  });

  it('labels a card with the last 4 digits', () => {
    expect(formatPaymentMethodLabel('card', '4242')).toBe('Card •••• 4242');
    expect(formatPaymentMethodLabel('card', '4111 1111 1111 1234')).toBe(
      'Card •••• 1234',
    );
  });

  it('labels a card without digits as Card', () => {
    expect(formatPaymentMethodLabel('card')).toBe('Card');
    expect(formatPaymentMethodLabel('card', null)).toBe('Card');
    expect(formatPaymentMethodLabel('card', 'abcd')).toBe('Card');
  });

  it('labels legacy methods', () => {
    expect(formatPaymentMethodLabel('apple-pay')).toBe('Apple Pay');
    expect(formatPaymentMethodLabel('paypal')).toBe('PayPal');
  });

  it('falls back to PromptPay for missing or unknown values', () => {
    expect(formatPaymentMethodLabel()).toBe('PromptPay');
    expect(formatPaymentMethodLabel(null)).toBe('PromptPay');
    expect(formatPaymentMethodLabel('bitcoin')).toBe('PromptPay');
  });
});
