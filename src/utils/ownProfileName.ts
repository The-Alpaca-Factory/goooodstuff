// The store holds the placeholder profile until this User's account has loaded
export function ownProfileName(
  profile: { id?: string; name?: string },
  userId: string | undefined,
): string {
  if (!userId || profile.id !== userId) return '';
  return profile.name?.trim() ?? '';
}
