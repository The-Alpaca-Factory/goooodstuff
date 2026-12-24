const SAFE_DATA_IMAGE =
  /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;
const LOCAL_HTTP = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//;

// Host-controlled URLs reach <a href> and fetch(), so only image-safe schemes may pass (#58).
export function isSafeQrImageUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const url = raw.trim();
  if (url === '' || url !== raw) return false;
  if (SAFE_DATA_IMAGE.test(url)) return true;
  if (LOCAL_HTTP.test(url)) return true;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

// Mirrors the listings_images_safe_urls check; data: images are uploaded to Storage before save.
export function isSafeListingImageUrl(raw: string): boolean {
  const url = raw.trim();
  if (/^\/[^/\s]/.test(url)) return true;
  if (url.startsWith('data:image/')) return SAFE_DATA_IMAGE.test(url);
  return isSafeQrImageUrl(url);
}

const LEGACY_ACTIVITY_PNG =
  /^(\/(?:[^/\s]+\/)*images\/activities\/[a-z0-9-]+)\.png$/;

// Preset photos were PNG before #18; saved listings and bookings still hold the old path.
export function migrateLegacyActivityImageUrl(url: string): string {
  return url.replace(LEGACY_ACTIVITY_PNG, '$1.webp');
}

// The same rule as is_google_maps_url in the database; tests/helpers/googleMapsUrls.ts holds the shared cases
const GOOGLE_MAPS_URL =
  /^https:\/\/(maps\.app\.goo\.gl|maps\.google\.com|maps\.google\.co\.th|goo\.gl\/maps|(www\.)?google\.(com|co\.th)\/maps)([/?#][^\s\\]*)?$/i;
const DOT_SEGMENT = /^https:\/\/[^?#]*\/(\.|%2e){1,2}([/?#]|$)/i;

export function getSafeGoogleMapsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const url = raw.trim();
  // The older column check wants a lower-case scheme
  if (!url.startsWith('https://')) return null;
  return GOOGLE_MAPS_URL.test(url) && !DOT_SEGMENT.test(url) ? url : null;
}
