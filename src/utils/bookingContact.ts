export function resolveInitialContact(
  dbContact: string | null | undefined,
  profileContact: string | undefined,
  profilePhone: string | undefined,
  isSupabaseConfigured: boolean,
): string {
  const fromDb = dbContact?.trim();
  if (fromDb) return fromDb;
  const fromProfile = profileContact?.trim();
  if (fromProfile && !fromProfile.includes('@')) {
    return fromProfile;
  }
  if (!isSupabaseConfigured && profilePhone?.trim()) {
    return profilePhone.trim();
  }
  return '';
}
