import type { User } from '@supabase/supabase-js';
import type { OAuthLoginMethod } from '../checkout/checkout';

export const SIGN_IN_METHODS = [
  'email',
  'google',
  'facebook',
  'line',
] as const satisfies readonly ('email' | OAuthLoginMethod)[];

export type SignInMethod = (typeof SIGN_IN_METHODS)[number];

type AuthUser = Pick<User, 'app_metadata'> | null;

// Supabase names each provider on the User; LINE is a custom provider
const PROVIDER_METHODS: Record<string, SignInMethod> = {
  google: 'google',
  facebook: 'facebook',
  'custom:line': 'line',
};

// The way the User was created
export function getSignInMethod(user: AuthUser): SignInMethod {
  return PROVIDER_METHODS[user?.app_metadata?.provider ?? ''] ?? 'email';
}

// True only when LINE or Facebook are the User's only ways in
export function isSocialOnlyUser(user: AuthUser): boolean {
  const providers: string[] = user?.app_metadata?.providers ?? [];
  return (
    providers.length > 0 &&
    providers.every((p) => p === 'facebook' || p === 'custom:line')
  );
}
