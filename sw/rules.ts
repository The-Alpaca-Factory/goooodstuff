// Pure rules of the service worker, kept apart so unit tests can import them without a worker scope.

export const LISTING_PHOTO_CACHE = 'listing-photos-v1';
export const LISTING_PHOTO_MAX_ENTRIES = 60;
export const LISTING_PHOTO_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const NAVIGATION_TIMEOUT_MS = 4000;

// Public Storage objects (listing photos and public PromptPay QRs: public data at unique paths) and the bundled preset photos only. Signed URLs (/object/sign/), REST and Auth never match.
export function isListingPhoto(url: URL, selfOrigin: string): boolean {
  if (url.pathname.startsWith('/storage/v1/object/public/')) return true;
  return (
    url.origin === selfOrigin && /\/images\/activities\//.test(url.pathname)
  );
}

// The Worker answers these itself, and they carry private or live data.
export function isNavigationExcluded(pathname: string, base: string): boolean {
  const path = pathname.startsWith(base)
    ? pathname.slice(base.length - 1)
    : pathname;
  return /^\/(api|ingest|sw\.js|sitemap\.xml|robots\.txt)(\/|$)/.test(path);
}
