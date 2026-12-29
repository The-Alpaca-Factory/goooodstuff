import {
  isTikTokHost,
  parseListingVideoUrl,
  parseTikTokVideoPath,
} from '../../shared/utils/listingVideo';
import { apiError, jsonResponse } from '../http';
import { log } from '../log';
import type { RouteContext } from '../types';

const MAX_URL_LENGTH = 300;
const MAX_REDIRECTS = 5;
const HOP_TIMEOUT_MS = 5000;

export function parseResolveListingVideoPayload(
  value: unknown,
): { url: string } | string {
  const url = (value as { url?: unknown } | null)?.url;
  if (typeof url !== 'string' || url.length > MAX_URL_LENGTH) {
    return 'url is required.';
  }
  const parsed = parseListingVideoUrl(url);
  return parsed.kind === 'tiktokShortLink'
    ? { url: parsed.url }
    : 'url must be a vt.tiktok.com or vm.tiktok.com link.';
}

// One Studio per owner (unique owner_id), so a Host has exactly one row
async function isHost(ctx: RouteContext): Promise<boolean> {
  const { data, error } = await ctx.userClient
    .from('studios')
    .select('id')
    .eq('owner_id', ctx.userId)
    .maybeSingle();
  return !error && data !== null;
}

// Follows the short link by hand so that no hop can leave tiktok.com (SSRF guard)
async function followTikTokShortLink(
  start: string,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  let current = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (current.protocol !== 'https:' || !isTikTokHost(current.hostname)) {
      return null;
    }
    const id = parseTikTokVideoPath(current.pathname);
    if (id && !/^v[mt]\./i.test(current.hostname)) return id;
    if (hop === MAX_REDIRECTS) return null;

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
  }
  return null;
}

export async function handleResolveListingVideo(
  payload: { url: string },
  ctx: RouteContext,
) {
  if (!(await isHost(ctx))) {
    return apiError('Only Hosts can add a Listing Video', 403);
  }
  let id: string | null;
  try {
    id = await followTikTokShortLink(payload.url, ctx.fetch);
  } catch (error) {
    log('warn', 'tiktok short link failed', {
      message: error instanceof Error ? error.message : String(error),
    });
    return apiError('Could not reach TikTok', 502);
  }
  if (!id) {
    return apiError(
      'That link does not open a TikTok video or photo post',
      422,
    );
  }
  return jsonResponse({ platform: 'tiktok' as const, id });
}
