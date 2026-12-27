// Quantifiers are bounded, so a long run of word characters cannot make the match quadratic
const EMAIL =
  /[\w.+-]{1,64}(?:@|%40)[\w-]{1,63}(?:\.[\w-]{1,63}){0,8}\.[a-z]{2,24}/gi;
const MAX_STRING_LENGTH = 2000;
// +66 and 66 numbers, and 0-prefixed mobile and landline numbers, with or without dashes or spaces
const THAI_PHONE =
  /(?<![\w-])(?:\+?66[-\s]?\d{1,2}|0\d{1,2})[-\s]?\d{3}[-\s]?\d{3,4}(?![\w-])/g;

// Supabase auth redirects carry tokens in the query (code, token_hash) and in the fragment (access_token, refresh_token)
const TOKEN_PARAM =
  /([?&#;]|^)((?:provider_)?(?:refresh_)?(?:access_)?token(?:_hash)?|code)=[^&\s"'<>#]*/gi;
const JWT = /eyJ[\w-]{1,256}\.[\w-]{1,4096}\.[\w-]{0,4096}/g;
const BEARER = /Bearer\s+\S+/g;
const JSON_TOKEN =
  /"(?:access|refresh|provider)_token"\s{0,16}:\s{0,16}"[^"]{0,4096}"/gi;
// After the cut, a credential may be left half-written, so these match without a closing part
const PARTIAL_JWT = /eyJ[\w-]+(?:\.[\w-]*)*/g;
const PARTIAL_JSON_TOKEN =
  /"(?:access|refresh|provider)_token"\s*:\s*"[^"]*"?/gi;
const PARTIAL_EMAIL = /[\w.+-]{1,64}(?:@|%40)[\w.-]*$/;
const FRAGMENT = /#[^\s"'<>]*/g;

// A fragment is dropped when the text run before it holds a path or a URL; the scan back stops at the previous delimiter, so the total cost stays linear
function stripUrlFragments(text: string): string {
  return text.replace(FRAGMENT, (fragment, offset: number) => {
    let start = offset;
    while (start > 0 && !/[\s"'<>#]/.test(text[start - 1])) start -= 1;
    return text.slice(start, offset).includes('/') ? '' : fragment;
  });
}

export const REDACTED = '[redacted]';

// Scrubs the whole string first, then cuts it, so a credential at the cut point is still matched
export function scrubText(text: string): string {
  const scrubbed = stripUrlFragments(
    text
      .replace(JSON_TOKEN, REDACTED)
      .replace(BEARER, REDACTED)
      .replace(JWT, REDACTED)
      .replace(TOKEN_PARAM, `$1$2=${REDACTED}`),
  )
    .replace(EMAIL, REDACTED)
    .replace(THAI_PHONE, REDACTED);
  if (scrubbed.length <= MAX_STRING_LENGTH) return scrubbed;
  return scrubbed
    .slice(0, MAX_STRING_LENGTH)
    .replace(PARTIAL_JSON_TOKEN, REDACTED)
    .replace(PARTIAL_JWT, REDACTED)
    .replace(PARTIAL_EMAIL, REDACTED);
}

// Cleans every string in a payload, such as the properties of an exception event
export function scrubDeep<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubText(value) as T;
  if (value === null || typeof value !== 'object') return value;
  // Too deep to inspect, so it is dropped rather than sent unscrubbed
  if (depth > 12) return REDACTED as T;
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
