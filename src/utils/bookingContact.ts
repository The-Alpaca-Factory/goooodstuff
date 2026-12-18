const THAI_PHONE = /^(?:\+66|66|0)\d{8,9}$/;
const LINE_ID = /^[a-z0-9._-]{4,20}$/i;

// A saved contact may be an email (an old sign-up value), but Guest contact is a phone number or LINE ID
export function isPrefillableContact(
  value: string | null | undefined,
): boolean {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.includes('@')) return false;
  const phone = trimmed.replace(/[\s()-]/g, '');
  return THAI_PHONE.test(phone) || LINE_ID.test(trimmed);
}

export function resolveInitialContact(
  dbContact: string | null | undefined,
  profileContact: string | undefined,
): string {
  for (const candidate of [dbContact, profileContact]) {
    if (isPrefillableContact(candidate)) return candidate!.trim();
  }
  return '';
}
