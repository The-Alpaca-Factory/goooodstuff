import {
  isGoogleHost,
  isShortGoogleMapsUrl,
  readGoogleMapsPlace,
  type GoogleMapsPlace,
} from '../../shared/utils/googleMapsLink';
import { getSafeGoogleMapsUrl } from '../../shared/utils/url';
import { apiError, jsonResponse } from '../http';
import { log } from '../log';
import type { RouteContext } from '../types';

const MAX_URL_LENGTH = 300;
const MAX_REDIRECTS = 3;
const HOP_TIMEOUT_MS = 5000;

export function parseResolveGoogleMapsLinkPayload(
  value: unknown,
): { url: string } | string {
  const raw = (value as { url?: unknown } | null)?.url;
  if (typeof raw !== 'string' || raw.length > MAX_URL_LENGTH) {
    return 'url is required.';
  }
  const url = getSafeGoogleMapsUrl(raw);
  return url && isShortGoogleMapsUrl(url)
    ? { url }
    : 'url must be a maps.app.goo.gl or goo.gl/maps link.';
}

// Requests only the short link hosts, and only reads the Google address they point to (SSRF guard)
async function followShortLink(
  start: string,
  fetchImpl: typeof fetch,
): Promise<GoogleMapsPlace | null> {
  let current = new URL(start);
  for (let hop = 0; hop < MAX_REDIRECTS; hop++) {
    const res = await fetchImpl(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; link-resolver)' },
      signal: AbortSignal.timeout(HOP_TIMEOUT_MS),
    });
    await res.body?.cancel();
    const location = res.headers.get('Location');
    if (res.status < 300 || res.status >= 400 || !location) return null;
    try {
      current = new URL(location, current);
    } catch {
      return null;
    }
    if (current.protocol !== 'https:') return null;
    if (isGoogleHost(current.hostname)) {
      return readGoogleMapsPlace(current.toString());
    }
    if (!isShortGoogleMapsUrl(current.toString())) return null;
  }
  return null;
}

export async function handleResolveGoogleMapsLink(
  payload: { url: string },
  ctx: Pick<RouteContext, 'fetch'>,
) {
  let place: GoogleMapsPlace | null;
  try {
    place = await followShortLink(payload.url, ctx.fetch);
  } catch (error) {
    log('warn', 'google maps short link failed', {
      message: error instanceof Error ? error.message : String(error),
    });
    return apiError('Could not reach Google Maps', 502);
  }
  if (!place) return apiError('That link does not open a place', 422);
  return jsonResponse(place);
}
