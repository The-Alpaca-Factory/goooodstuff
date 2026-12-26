import type { Language } from '../src/i18n/language';
import enCommon from '../src/i18n/locales/en/common';
import thCommon from '../src/i18n/locales/th/common';
import {
  LISTING_CARD_SELECT,
  PUBLIC_LISTINGS_VIEW,
} from '../src/services/listingCardQuery';
import { mapPublishedListingRows } from '../src/services/listingCardMapper';
import { neighborhoodLabel } from '../src/utils/neighborhoodLabel';
import { fetchAppShell } from './appShell';
import {
  fetchLocalizedShell,
  pageLanguage,
  plainRequest,
  withLanguage,
} from './discover';
import { errorFields, log } from './log';
import { shortenText, withPreview, type PagePreview } from './preview';
import type { Env } from './types';

export const STUDIOS_PREFIX = '/studios/';

// Longer than the listing wait: a crawler keeps what it gets first, and these reads have no cache
export const STUDIO_TIMEOUT_MS = 1_000;

// Under /images/, which the service worker does not precache
const FALLBACK_IMAGE = {
  path: '/images/preview-default.png',
  width: 1200,
  height: 630,
};

// Only the characters a slug can hold, so the value is safe in a PostgREST filter
const STUDIO_PATH = /^\/studios\/([a-z0-9-]+)\/?$/;

type StudioEnv = Pick<
  Env,
  | 'ASSETS'
  | 'SUPABASE_URL'
  | 'SUPABASE_ANON_KEY'
  | 'POSTHOG_KEY'
  | 'ENVIRONMENT'
  | 'FLAG_OVERRIDES'
>;

interface StudioRow {
  slug: string;
  name: string;
  bio: string | null;
  primary_neighborhood: string | null;
}

const NO_BIO: Record<Language, (name: string, neighborhood: string) => string> =
  {
    en: (name, neighborhood) =>
      `See the upcoming sessions of ${name}${neighborhood ? ` in ${neighborhood}` : ''}.`,
    th: (name, neighborhood) =>
      `ดูรอบที่กำลังจะถึงของ ${name}${neighborhood ? ` ย่าน${neighborhood}` : ''}`,
  };

export function matchStudioSlug(pathname: string): string | null {
  return STUDIO_PATH.exec(pathname)?.[1] ?? null;
}

// The anon key, so RLS and column grants decide what can reach the HTML. Null is a Studio the public cannot see.
async function readStudio(
  env: StudioEnv,
  slug: string,
  now: Date,
  fetcher: typeof fetch,
): Promise<{ studio: StudioRow; cover: string | null } | null> {
  const base = env.SUPABASE_URL.trim().replace(/\/+$/, '');
  const signal = AbortSignal.timeout(STUDIO_TIMEOUT_MS);
  const read = async (table: string, params: Record<string, string>) => {
    const res = await fetcher(
      `${base}/rest/v1/${table}?${new URLSearchParams(params)}`,
      {
        headers: {
          apikey: env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
          Accept: 'application/json',
        },
        signal,
      },
    );
    if (!res.ok) throw new Error(`${table} read returned ${res.status}`);
    return (await res.json()) as unknown[];
  };

  const [studios, listingRows] = await Promise.all([
    read('studios', {
      select: 'slug,name,bio,primary_neighborhood',
      slug: `eq.${slug}`,
    }),
    read(PUBLIC_LISTINGS_VIEW, {
      select: LISTING_CARD_SELECT.replace(/\s+/g, ''),
      'studio.slug': `eq.${slug}`,
      'sessions.starts_at': `gt.${now.toISOString()}`,
      'sessions.status': 'neq.cancelled',
      'sessions.order': 'starts_at.asc',
      'sessions.limit': '1',
    }),
  ]);
  const studio = studios[0] as StudioRow | undefined;
  if (!studio) return null;

  let cover: string | null = null;
  let soonest = Infinity;
  for (const listing of mapPublishedListingRows(listingRows, now)) {
    const startsAt = Date.parse(listing.sessions?.[0]?.startsAt ?? '');
    if (startsAt < soonest) {
      soonest = startsAt;
      cover = listing.images[0]?.url ?? null;
    }
  }
  return { studio, cover };
}

// A crawler cannot open a data: URL
function previewImage(
  cover: string | null,
  origin: string,
): Pick<PagePreview, 'image' | 'imageWidth' | 'imageHeight'> {
  if (cover && !cover.startsWith('data:')) {
    return { image: new URL(cover, origin).href };
  }
  return {
    image: new URL(FALLBACK_IMAGE.path, origin).href,
    imageWidth: FALLBACK_IMAGE.width,
    imageHeight: FALLBACK_IMAGE.height,
  };
}

export async function handleStudioRequest(
  req: Request,
  env: StudioEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'GET') return fetchAppShell(req, env);
  const { origin, pathname } = new URL(req.url);
  const slug = matchStudioSlug(pathname);
  const language = pageLanguage(req, env, ctx, fetcher);
  const shell = async () => fetchLocalizedShell(req, env, await language);
  if (!slug || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return shell();

  try {
    const found = await readStudio(env, slug, new Date(), fetcher);
    if (!found) return shell();
    const page = await env.ASSETS.fetch(plainRequest(req));
    if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) {
      return page;
    }
    const { studio, cover } = found;
    const lang = await language;
    const neighborhood = neighborhoodLabel(
      studio.primary_neighborhood ?? '',
      (lang === 'th' ? thCommon : enCommon).neighborhood,
    );
    return withPreview(withLanguage(page, lang), {
      title: `${studio.name} | Goooodstuff`,
      description: shortenText(
        studio.bio?.trim() || NO_BIO[lang](studio.name, neighborhood),
      ),
      url: new URL(`${STUDIOS_PREFIX}${studio.slug}`, origin).href,
      ...previewImage(cover, origin),
    });
  } catch (error) {
    log('warn', 'studio preview skipped', errorFields(error));
    return shell();
  }
}
