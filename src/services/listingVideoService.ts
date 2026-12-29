import { createApiClient } from '../lib/notificationApi';
import { supabase, type DbClient } from '../lib/supabase';
import type { ListingVideo } from '../../shared/types';
import { isListingVideo } from '../../shared/utils/listingVideo';

export type ResolveTikTokShortLinkResult =
  | { video: ListingVideo; error: null }
  | { video: null; error: string };

const UNREACHABLE =
  'Could not check this short link. Open it in TikTok, then copy the full link.';

export async function resolveTikTokShortLink(
  url: string,
  client: DbClient = supabase,
): Promise<ResolveTikTokShortLinkResult> {
  try {
    const res = await createApiClient(client).api[
      'listing-video'
    ].resolve.$post({ json: { url } });
    const body = (await res.json().catch(() => null)) as unknown;
    if (res.ok && isListingVideo(body)) {
      return { video: { platform: body.platform, id: body.id }, error: null };
    }
    if (res.status === 422) {
      return {
        video: null,
        error: 'That link does not open a TikTok video or photo post.',
      };
    }
    return { video: null, error: UNREACHABLE };
  } catch {
    return { video: null, error: UNREACHABLE };
  }
}
