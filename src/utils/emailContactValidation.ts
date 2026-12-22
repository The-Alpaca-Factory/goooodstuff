export const EXAMPLE_HOST_EMAIL = 'ploy@goooodstuff.th';
export const EXAMPLE_GUEST_EMAIL = 'mint@example.com';

export function validateEmailAddress(
  value: string,
  exampleEmail: string,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Please enter your email address.';
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return emailPattern.test(trimmed)
    ? null
    : `Please enter a valid email address (e.g. ${exampleEmail}).`;
}

export function validateEmailOrThaiPhone(
  value: string,
  exampleEmail: string,
): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Please enter your email or Thai phone number.';
  }
  if (trimmed.includes('@')) {
    return validateEmailAddress(trimmed, exampleEmail);
  }
  const phoneAllowedPattern = /^[+\d\s\-()]+$/;
  const digitCount = trimmed.replace(/\D/g, '').length;
  if (phoneAllowedPattern.test(trimmed) && digitCount >= 8) {
    return null;
  }
  return 'Enter a valid email or Thai phone number (at least 8 digits).';
}

export function looksLikePhoneContact(value: string): boolean {
  return (
    value.trim().length > 0 &&
    !value.includes('@') &&
    /^[+\d]/.test(value.trim())
  );
}
