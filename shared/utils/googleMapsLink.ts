import type { MapPin } from '../types';
import { getSafeGoogleMapsUrl } from './url';

export interface GoogleMapsPlace {
  pin: MapPin | null;
  name: string | null;
}

const MAX_NAME_LENGTH = 200;
const NUMBER = String.raw`-?\d{1,3}(?:\.\d+)?`;
const PLACE_PIN = new RegExp(`!3d(${NUMBER})!4d(${NUMBER})`);
const COORDINATES = new RegExp(`^(${NUMBER}),\\s*(${NUMBER})$`);
const DEGREES = /^\d{1,3}°/;
const GOOGLE_HOST = /^(www\.|maps\.)?google\.(com|co)(\.[a-z]{2})?$/i;

export function toMapPin(lat: unknown, lng: unknown): MapPin | null {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function parsePin(text: string): MapPin | null {
  const match = COORDINATES.exec(text.trim());
  return match ? toMapPin(Number(match[1]), Number(match[2])) : null;
}

export function isGoogleHost(hostname: string): boolean {
  return GOOGLE_HOST.test(hostname);
}

// These hold no place themselves; the Worker follows their redirect
export function isShortGoogleMapsUrl(raw: string): boolean {
  return /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(raw);
}

// A share from the phone app can put the place name before the link
export function findGoogleMapsUrl(text: string): string | null {
  for (const word of text.split(/\s+/)) {
    const url = getSafeGoogleMapsUrl(word);
    if (url) return url;
  }
  return null;
}

export function readGoogleMapsPlace(raw: string): GoogleMapsPlace {
  const nothing = { pin: null, name: null };
  let url: URL;
  let path: string;
  try {
    url = new URL(raw);
    path = decodeURIComponent(url.pathname.replaceAll('+', ' '));
  } catch {
    return nothing;
  }
  if (!isGoogleHost(url.hostname)) return nothing;

  const inPath = /^\/maps\/(?:place|search)\/([^/@][^/]*)/.exec(path)?.[1];
  const inQuery = url.searchParams.get('query') ?? url.searchParams.get('q');
  const text = (inPath ?? inQuery ?? '').trim();
  const textPin = parsePin(text);

  // The "@lat,lng" part is only the centre of the view, so it is never used as the pin
  const match = path.startsWith('/maps/dir/') ? null : PLACE_PIN.exec(path);
  const pin = match ? toMapPin(Number(match[1]), Number(match[2])) : textPin;
  const isName = text !== '' && !textPin && !DEGREES.test(text);
  return { pin, name: isName ? text.slice(0, MAX_NAME_LENGTH) : null };
}

const SEARCH_LINK = 'https://www.google.com/maps/search/?api=1&query=';

export function googleMapsUrlForPin(pin: MapPin): string {
  return `${SEARCH_LINK}${pin.lat.toFixed(6)}%2C${pin.lng.toFixed(6)}`;
}

export function isPinOnlyGoogleMapsUrl(url: string): boolean {
  return url.startsWith(SEARCH_LINK) && readGoogleMapsPlace(url).pin !== null;
}
