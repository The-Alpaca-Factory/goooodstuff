import type { StudioVerificationStatus, UserProfile } from '../types';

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

export function getStudioVerificationLabel(
  status: StudioVerificationStatus,
): string {
  if (status === 'approved') return 'Verified Studio';
  if (status === 'rejected') return 'Studio Verification Needs Update';
  if (status === 'unverified') return 'Unverified Studio';
  return 'Studio Pending Verification';
}
