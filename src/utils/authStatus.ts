export interface AuthStatusInput {
  isSupabaseConfigured: boolean;
  authLoading?: boolean;
  hasSupabaseUser: boolean;
  isLocalAuthenticated: boolean;
}

export function isUserSignedIn({
  isSupabaseConfigured,
  hasSupabaseUser,
  isLocalAuthenticated,
}: AuthStatusInput): boolean {
  return isSupabaseConfigured ? hasSupabaseUser : isLocalAuthenticated;
}

export function requiresUserSignIn({
  isSupabaseConfigured,
  authLoading = false,
  hasSupabaseUser,
  isLocalAuthenticated,
}: AuthStatusInput): boolean {
  if (isSupabaseConfigured) {
    return !authLoading && !hasSupabaseUser;
  }
  return !isLocalAuthenticated;
}

export function buildLoginRedirectUrl(targetPath: string): string {
  return `/login?redirect=${encodeURIComponent(targetPath)}`;
}
