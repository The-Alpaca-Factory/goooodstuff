import { authErrorText } from './authErrorText';
import {
  appendRedirectQuery,
  parseSafeRedirectPath,
} from '../../shared/utils/navigation';

const ERROR_PARAMS = ['error', 'error_code', 'error_description'];

// Their `error` can be access_denied too, so they are read before it
const ACCOUNT_ERROR_CODES = new Set([
  'identity_already_exists',
  'email_exists',
  'provider_email_needs_verification',
]);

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

    const errorCode = readParam(params, 'error_code');
    if (errorCode && ACCOUNT_ERROR_CODES.has(errorCode)) {
      return authErrorText({ message: description ?? '', code: errorCode });
    }
    if (code === 'access_denied') {
      return 'Sign-in was cancelled. You can try again anytime.';
    }
    if (description) {
      return description;
    }
    return 'Could not complete sign-in. Please try again.';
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

// The page to come back to, without the error of an earlier try
export function buildReturnUrl(href: string): string {
  const url = new URL(href);
  ERROR_PARAMS.forEach((param) => url.searchParams.delete(param));
  url.hash = '';
  return url.toString();
}
