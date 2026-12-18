// Supabase puts the tokens of a sign-in email link in the URL hash; Google sign-in has no `type`
export function isEmailLinkSignIn(hash: string): boolean {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (!params.get('access_token')) return false;
  const type = params.get('type');
  return type === 'magiclink' || type === 'signup' || type === 'email';
}
