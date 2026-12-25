import type { User } from '@supabase/supabase-js';

// The auth server applies it only when the request creates the User
export const PASSWORD_PENDING = { password_pending: true };
export const PASSWORD_SET = { password_pending: false };

export function isPasswordPending(
  user: Pick<User, 'user_metadata' | 'app_metadata'> | null,
): boolean {
  if (!user || user.user_metadata?.password_pending !== true) return false;
  // An unused code request leaves the mark, and a later OAuth sign-up is linked to that User
  return !user.app_metadata?.providers?.some(
    (provider) => provider !== 'email',
  );
}
