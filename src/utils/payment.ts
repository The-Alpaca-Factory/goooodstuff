import type { PaymentMethod } from '../../shared/types';

// Saved bookings can hold the legacy 'apple-pay' or 'paypal' values
export function normalizePaymentMethod(raw: unknown): PaymentMethod | 'card' {
  if (raw === 'card' || raw === 'free' || raw === 'walk_in') return raw;
  return 'promptpay';
}

// Legacy saved values still get a label, so old bookings render
export function formatPaymentMethodLabel(
  paymentMethod?: string | null,
  cardLast4?: string | null,
): string {
  switch (paymentMethod) {
    case 'promptpay':
      return 'PromptPay';
    case 'free':
      return 'Free booking';
    case 'walk_in':
      return 'Walk-in Guest';
    case 'card': {
      const digits = cardLast4?.replace(/\D/g, '').slice(-4);
      return digits ? `Card •••• ${digits}` : 'Card';
    }
    case 'apple-pay':
      return 'Apple Pay';
    case 'paypal':
      return 'PayPal';
    default:
      return 'PromptPay';
  }
}
