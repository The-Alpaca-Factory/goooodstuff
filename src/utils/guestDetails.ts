export interface GuestDetailsValues {
  name: string;
  contact: string;
  note: string;
}

export const CONTACT_REQUIRED_MESSAGE =
  'Please enter your Thai phone number or LINE ID so the Host can reach you.';

export function validateGuestDetails(values: GuestDetailsValues): {
  contact?: string;
} {
  return values.contact.trim() ? {} : { contact: CONTACT_REQUIRED_MESSAGE };
}
