import type { UserProfile } from '../../shared/types';
import {
  EXAMPLE_GUEST_EMAIL,
  validateEmailAddress,
} from './emailContactValidation';

const LINE_CONTACT_SEPARATOR = ' · LINE: ';

export interface ContactDetailsFormValues {
  name: string;
  phone: string;
  lineId: string;
  email: string;
}

export interface ContactDetailsFormErrors {
  email?: string;
}

export function extractContactFormValues(
  profile: Pick<UserProfile, 'name' | 'phone' | 'contact' | 'email'>,
): ContactDetailsFormValues {
  const rawContact = profile.contact?.trim() ?? '';
  const rawPhone = profile.phone?.trim() ?? '';
  const stripLineSuffix = (value: string) => {
    const idx = value.indexOf(LINE_CONTACT_SEPARATOR);
    return idx === -1 ? value : value.slice(0, idx).trim();
  };

  let phone = '';
  let lineId = '';

  const sepIdx = rawContact.indexOf(LINE_CONTACT_SEPARATOR);
  if (sepIdx !== -1) {
    phone = rawContact.slice(0, sepIdx).trim();
    lineId = rawContact.slice(sepIdx + LINE_CONTACT_SEPARATOR.length).trim();
  } else if (rawContact) {
    if (/^[+\d]/.test(rawContact) && !rawContact.includes('@')) {
      phone = rawContact;
    } else {
      phone = stripLineSuffix(rawPhone);
      lineId = rawContact;
    }
  } else if (rawPhone) {
    phone = stripLineSuffix(rawPhone);
  }

  return {
    name: profile.name ?? '',
    phone,
    lineId,
    email: profile.email?.trim() ?? '',
  };
}

export function validateContactDetailsForm(
  values: ContactDetailsFormValues,
): ContactDetailsFormErrors {
  const errors: ContactDetailsFormErrors = {};
  const cleanEmail = values.email.trim();
  if (cleanEmail) {
    const emailError = validateEmailAddress(cleanEmail, EXAMPLE_GUEST_EMAIL);
    if (emailError) {
      errors.email = emailError;
    }
  }
  return errors;
}

export function buildContactDetailsUpdate(
  currentProfile: Pick<UserProfile, 'name' | 'email'>,
  values: ContactDetailsFormValues,
): Partial<UserProfile> {
  const cleanName = values.name.trim() || currentProfile.name;
  const cleanPhone = values.phone.trim();
  const cleanLineId = values.lineId.trim();
  const cleanEmail = values.email.trim();

  let contact: string | undefined;
  if (cleanPhone && cleanLineId) {
    contact = `${cleanPhone}${LINE_CONTACT_SEPARATOR}${cleanLineId}`;
  } else if (cleanPhone) {
    contact = cleanPhone;
  } else if (cleanLineId) {
    contact = cleanLineId;
  }

  const update: Partial<UserProfile> = {
    name: cleanName,
    phone: cleanPhone,
    contact,
  };

  if (cleanEmail !== (currentProfile.email?.trim() ?? '')) {
    update.email = cleanEmail;
  }

  return update;
}

export function buildContactUpdate(
  currentName: string,
  nameDraft: string,
  contactDraft: string,
): Partial<UserProfile> {
  const cleanName = nameDraft.trim() || currentName;
  const cleanContact = contactDraft.trim();
  return {
    name: cleanName,
    contact: cleanContact || undefined,
    ...(!cleanContact
      ? { phone: undefined }
      : /^[+\d]/.test(cleanContact)
        ? { phone: cleanContact }
        : {}),
  };
}

export function toggleInList<T>(
  list: T[],
  item: T,
): { exists: boolean; next: T[] } {
  const exists = list.includes(item);
  const next = exists ? list.filter((x) => x !== item) : [...list, item];
  return { exists, next };
}

export function removeCustomCategory(
  current: string[] | undefined,
  label: string,
): string[] | undefined {
  const next = (current ?? []).filter((item) => item !== label);
  return next.length > 0 ? next : undefined;
}

export function getCustomSavedAreas(
  savedAreas: string[],
  presets: string[],
): string[] {
  return savedAreas.filter(
    (area) =>
      !presets.some(
        (preset) => preset.toLowerCase() === area.trim().toLowerCase(),
      ),
  );
}
