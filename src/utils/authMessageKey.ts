import errors from '../i18n/locales/en/account';
import { isNetworkFailureMessage } from './offlineCopy';

// Sign-in and onboarding keep error text in English; this finds its message, so raw provider text never shows.
export type AuthMessage =
  | { key: `errors.${keyof typeof errors.errors}` }
  | { key: 'errorPatterns.emailInvalid'; values: { example: string } }
  | { key: 'errorPatterns.waitSeconds'; values: { seconds: string } }
  | { key: 'errorPatterns.passwordLength'; values: { length: string } }
  | { key: 'common:errors.network' }
  | { key: 'common:errors.generic' };

const PATTERNS = [
  [
    'errorPatterns.emailInvalid',
    'example',
    /^Please enter a valid email address \(e\.g\. (.+)\)\.$/,
  ],
  [
    'errorPatterns.waitSeconds',
    'seconds',
    /^For security purposes, you can only request this after (\d+) seconds?\.$/,
  ],
  [
    'errorPatterns.passwordLength',
    'length',
    /^Password should be at least (\d+) characters\.$/,
  ],
] as const;

// Supabase rewords its messages; the code stays.
const CODES: Record<string, keyof typeof errors.errors> = {
  invalid_credentials: 'invalidCredentials',
  email_not_confirmed: 'emailNotConfirmed',
  otp_expired: 'codeExpired',
  user_already_exists: 'alreadyRegistered',
  over_email_send_rate_limit: 'emailRateLimit',
  over_request_rate_limit: 'requestRateLimit',
  same_password: 'samePassword',
  signup_disabled: 'signupsOff',
  weak_password: 'weakPassword',
  email_address_invalid: 'invalidEmailFormat',
};

// The text kept for a provider error: its own when it is known, else the known text for its code.
export function authErrorText(error: {
  message: string;
  code?: string;
}): string {
  const { key } = authMessageKey(error.message);
  if (key !== 'common:errors.generic') return error.message;
  const name = error.code ? CODES[error.code] : undefined;
  return name ? errors.errors[name] : error.message;
}

export function authMessageKey(message: string): AuthMessage {
  const known = Object.entries(errors.errors).find(
    ([, text]) => text.toLowerCase() === message.toLowerCase(),
  );
  if (known) {
    return { key: `errors.${known[0] as keyof typeof errors.errors}` };
  }
  for (const [key, name, pattern] of PATTERNS) {
    const value = pattern.exec(message)?.[1];
    if (value) return { key, values: { [name]: value } } as AuthMessage;
  }
  return isNetworkFailureMessage(message)
    ? { key: 'common:errors.network' }
    : { key: 'common:errors.generic' };
}
