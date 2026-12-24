export interface GuestDetailsValues {
  name: string;
  contact: string;
  note: string;
}

export const CONTACT_REQUIRED_MESSAGE =
  'Please enter your Thai phone number or LINE ID so the Host can reach you.';

// The bookings trigger holds the same limits and messages
export const GUEST_NAME_MAX = 100;
export const GUEST_CONTACT_MAX = 100;
export const GUEST_NOTE_MAX = 280;
export const NAME_TOO_LONG_MESSAGE =
  'Guest name must be 100 characters or fewer';
export const CONTACT_TOO_LONG_MESSAGE =
  'Guest contact must be 100 characters or fewer';
export const CONTACT_UNUSABLE_MESSAGE =
  'Guest contact must include a letter or a number';
export const NOTE_TOO_LONG_MESSAGE =
  'Guest note must be 280 characters or fewer';

// Counted in code points, as Postgres counts
const length = (value: string) => Array.from(value.trim()).length;

export const cutGuestName = (name: string): string =>
  Array.from(name).slice(0, GUEST_NAME_MAX).join('');

export function guestNameError(name: string): string | undefined {
  return length(name) > GUEST_NAME_MAX ? NAME_TOO_LONG_MESSAGE : undefined;
}

// An empty contact passes: each form decides whether it is required
export function guestContactError(contact: string): string | undefined {
  if (!contact.trim()) return undefined;
  if (length(contact) > GUEST_CONTACT_MAX) return CONTACT_TOO_LONG_MESSAGE;
  return /[\p{L}\p{Nd}]/u.test(contact) ? undefined : CONTACT_UNUSABLE_MESSAGE;
}

export function guestNoteError(note: string): string | undefined {
  return length(note) > GUEST_NOTE_MAX ? NOTE_TOO_LONG_MESSAGE : undefined;
}

export function validateGuestDetails(values: GuestDetailsValues): {
  name?: string;
  contact?: string;
  note?: string;
} {
  const name = guestNameError(values.name);
  const contact = values.contact.trim()
    ? guestContactError(values.contact)
    : CONTACT_REQUIRED_MESSAGE;
  const note = guestNoteError(values.note);
  return {
    ...(name ? { name } : {}),
    ...(contact ? { contact } : {}),
    ...(note ? { note } : {}),
  };
}
