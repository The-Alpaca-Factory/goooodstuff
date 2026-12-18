// Supabase puts the tokens of a sign-in email link in the URL hash; Google sign-in has no `type`
export function isEmailLinkSignIn(hash: string): boolean {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (!params.get('access_token')) return false;
  // A new User's link has type=signup; onboarding already sends signup_completed for it
  return params.get('type') === 'magiclink';
}
