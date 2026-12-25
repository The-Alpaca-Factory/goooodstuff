// In the entry, so it holds its own few texts: authMessageKey would bring every sign-in message with it.
const TEXTS: Record<string, string> = {
  invalid_credentials: 'Invalid login credentials',
  email_not_confirmed: 'Email not confirmed',
  otp_expired: 'Token has expired or is invalid',
  reauthentication_not_valid: 'Token has expired or is invalid',
  user_already_exists: 'User already registered',
  over_email_send_rate_limit: 'email rate limit exceeded',
  over_request_rate_limit: 'Request rate limit reached',
  same_password: 'New password should be different from the old password.',
  signup_disabled: 'Signups not allowed for this instance',
  weak_password:
    'Password is known to be weak and easy to guess, please choose a different one.',
  email_address_invalid: 'Unable to validate email address: invalid format',
  identity_already_exists:
    'This Facebook or LINE login is already connected to a Goooodstuff account. Use another one.',
  email_exists:
    'This email is already used by another account. Sign in to that account, or use another email.',
  provider_email_needs_verification:
    'Check your email to confirm your address, then sign in again.',
};

// These carry a number that says more than their code does
const SPECIFIC = /^(For security purposes|Password should be at least)/;

// Supabase rewords its messages; the code stays.
export function authErrorText({
  message,
  code,
}: {
  message: string;
  code?: string;
}): string {
  if (SPECIFIC.test(message)) return message;
  return (code && TEXTS[code]) || message;
}
