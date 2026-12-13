export interface AuthStatusInput {
  authLoading?: boolean;
  hasSupabaseUser: boolean;
}

export function isUserSignedIn({ hasSupabaseUser }: AuthStatusInput): boolean {
  return hasSupabaseUser;
}

export function requiresUserSignIn({
  authLoading = false,
  hasSupabaseUser,
}: AuthStatusInput): boolean {
  return !authLoading && !hasSupabaseUser;
}

export function buildLoginRedirectUrl(targetPath: string): string {
  return `/login?redirect=${encodeURIComponent(targetPath)}`;
}
