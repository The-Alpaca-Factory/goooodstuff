export function resolveInitialContact(
  dbContact: string | null | undefined,
  profileContact: string | undefined,
): string {
  const fromDb = dbContact?.trim();
  if (fromDb) return fromDb;
  const fromProfile = profileContact?.trim();
  if (fromProfile && !fromProfile.includes('@')) {
    return fromProfile;
  }
  return '';
}
