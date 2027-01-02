import type { MapPin } from '../../shared/types';
import {
  isShortGoogleMapsUrl,
  readGoogleMapsPlace,
  toMapPin,
  type GoogleMapsPlace,
} from '../../shared/utils/googleMapsLink';
import { createApiClient } from '../lib/notificationApi';
import { getSupabase } from '../lib/supabase';
import {
  filesForQuery,
  matchPlaces,
  placeFile,
  PLACES_BUCKET,
  PLACES_INDEX_FILE,
  type PlaceIndex,
  type PlaceRow,
} from '../utils/placeIndex';

export interface PlaceMatch {
  id: string;
  name: string;
  address: string;
  pin: MapPin;
}

async function readPlacesFile<T>(
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const client = await getSupabase();
  const { data } = client.storage.from(PLACES_BUCKET).getPublicUrl(path);
  const res = await fetch(data.publicUrl, { signal });
  if (!res.ok || !res.body) throw new Error(`Places file: ${res.status}`);
  const text = res.body.pipeThrough(new DecompressionStream('gzip'));
  return (await new Response(text).json()) as T;
}

let placeIndex: Promise<PlaceIndex> | null = null;

function loadPlaceIndex(): Promise<PlaceIndex> {
  // No signal: the next search uses the same index. A failure is tried again.
  placeIndex ??= readPlacesFile<PlaceIndex>(PLACES_INDEX_FILE).catch(
    (error: unknown) => {
      placeIndex = null;
      throw error;
    },
  );
  return placeIndex;
}

export async function searchPlaces(
  query: string,
  signal: AbortSignal,
): Promise<PlaceMatch[]> {
  const { folder, first } = await loadPlaceIndex();
  signal.throwIfAborted();
  const files = await Promise.all(
    filesForQuery(first, query).map((file) =>
      readPlacesFile<PlaceRow[]>(placeFile(folder, file), signal),
    ),
  );
  return matchPlaces(files.flat(), query).flatMap(
    ([name, address, lat, lng]) => {
      const pin = toMapPin(lat, lng);
      return pin ? [{ id: `${name}|${lat}|${lng}`, name, address, pin }] : [];
    },
  );
}

// Null when the link could not be checked
export async function readGoogleMapsLink(
  url: string,
): Promise<GoogleMapsPlace | null> {
  if (!isShortGoogleMapsUrl(url)) return readGoogleMapsPlace(url);
  try {
    const client = await getSupabase();
    const res = await createApiClient(client).api[
      'google-maps-link'
    ].resolve.$post({ json: { url } });
    if (!res.ok) return null;
    const body = (await res.json()) as GoogleMapsPlace;
    return {
      pin: toMapPin(body.pin?.lat, body.pin?.lng),
      name: typeof body.name === 'string' ? body.name : null,
    };
  } catch {
    return null;
  }
}
