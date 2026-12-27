import type { UserProfile } from '../../shared/types';

export function buildContactSync(cleanContact: string): Partial<UserProfile> {
  const contactSync: Partial<UserProfile> = {};
  if (cleanContact) {
    contactSync.contact = cleanContact;
    if (cleanContact.includes('@')) {
      contactSync.email = cleanContact;
    } else if (/^[+\d]/.test(cleanContact)) {
      contactSync.phone = cleanContact;
    }
  }
  return contactSync;
}
