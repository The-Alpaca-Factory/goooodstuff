import type { OAuthLoginMethod } from '../checkout/checkout';
import type { FeatureFlags } from '../../shared/lib/featureFlags';

const STORAGE_KEY = 'goooodstuff_sign_in_providers';

// The one list of provider buttons, in the order every screen shows them
export function listSignInProviders(
  flags: Partial<FeatureFlags> | undefined,
): OAuthLoginMethod[] {
  const providers: OAuthLoginMethod[] = [];
  if (flags?.['line-sign-in']) providers.push('line');
  providers.push('google');
  if (flags?.['facebook-sign-in']) providers.push('facebook');
  return providers;
}

export function readRememberedProviders(): OAuthLoginMethod[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const on = raw.split(',');
    return listSignInProviders({
      'line-sign-in': on.includes('line'),
      'facebook-sign-in': on.includes('facebook'),
    });
  } catch {
    return null;
  }
}

export function rememberProviders(providers: OAuthLoginMethod[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, providers.join(','));
  } catch {
    // Without storage the next visit waits for the flags again
  }
}
