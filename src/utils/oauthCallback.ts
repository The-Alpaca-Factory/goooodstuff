import { appendRedirectQuery, parseSafeRedirectPath } from './navigation';

function readParam(params: URLSearchParams, key: string): string | null {
  const value = params.get(key)?.trim();
  return value ? value : null;
}

export function parseOAuthCallbackError(
  search: string,
  hash: string,
): string | null {
  const sources = [
    new URLSearchParams(search.startsWith('?') ? search.slice(1) : search),
    new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash),
  ];

  for (const params of sources) {
    const code = readParam(params, 'error');
    const description = readParam(params, 'error_description');
    if (!code && !description) continue;

    if (code === 'access_denied') {
      return 'Google sign-in was cancelled. You can try again anytime.';
    }
    if (description) {
      return description;
    }
    return 'Could not complete Google sign-in. Please try again.';
  }

  return null;
}

export function buildOAuthCallbackUrl(
  origin: string,
  baseUrl: string,
  redirectPath?: string | null,
): string {
  if (!origin) return '';
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const safePath = parseSafeRedirectPath(redirectPath);
  const loginPath = appendRedirectQuery('login', safePath);
  return `${origin}${normalizedBase}${loginPath}`;
}
