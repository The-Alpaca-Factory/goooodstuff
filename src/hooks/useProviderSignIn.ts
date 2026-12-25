import type { OAuthLoginMethod } from '../checkout/checkout';
import { useAuthActions } from '../store/useAuthActions';
import type { AuthFormState } from './useAuthFormState';

export function useProviderSignIn(
  form: AuthFormState,
  redirectPath?: string | null,
) {
  const { signInWithGoogle, signInWithFacebook, signInWithLine } =
    useAuthActions();
  const actions = {
    google: signInWithGoogle,
    facebook: signInWithFacebook,
    line: signInWithLine,
  };

  return async (provider: OAuthLoginMethod) => {
    form.setError(null);
    form.setOauthError(null);
    form.setLoadingProvider(provider);
    // On success the page leaves for the provider, so the button stays busy
    const { error } = await actions[provider](redirectPath);
    if (error) {
      form.setLoadingProvider(null);
      form.setOauthError(error);
    }
  };
}
