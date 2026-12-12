const EMAIL = /[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi;
// +66 numbers, and 0-prefixed mobile and landline numbers, with or without dashes or spaces
const THAI_PHONE =
  /(?<![\w-])(?:\+66[-\s]?\d{1,2}|0\d{1,2})[-\s]?\d{3}[-\s]?\d{3,4}(?![\w-])/g;

// Supabase auth redirects carry tokens in the query (code, token_hash) and in the fragment (access_token, refresh_token)
const TOKEN_PARAM =
  /([?&#;]|^)((?:provider_)?(?:refresh_)?(?:access_)?token(?:_hash)?|code)=[^&\s"'<>#]*/gi;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const BEARER = /Bearer\s+\S+/g;
const JSON_TOKEN = /"(?:access|refresh|provider)_token"\s*:\s*"[^"]*"/gi;
const URL_FRAGMENT = /((?:https?:\/\/|\/)[^\s"'<>#]*)#[^\s"'<>]*/g;

export const REDACTED = '[redacted]';

export function scrubText(text: string): string {
  return text
    .replace(JSON_TOKEN, REDACTED)
    .replace(BEARER, REDACTED)
    .replace(JWT, REDACTED)
    .replace(TOKEN_PARAM, `$1$2=${REDACTED}`)
    .replace(URL_FRAGMENT, '$1')
    .replace(EMAIL, REDACTED)
    .replace(THAI_PHONE, REDACTED);
}

// Cleans every string in a payload, such as the properties of an exception event
export function scrubDeep<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubText(value) as T;
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => scrubDeep(item, depth + 1)) as T;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      scrubDeep(item, depth + 1),
    ]),
  ) as T;
}
