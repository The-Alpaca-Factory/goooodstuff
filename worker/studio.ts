import type { Language } from '../shared/i18n/language';
import enCommon from '../shared/i18n/locales/en/common';
import thCommon from '../shared/i18n/locales/th/common';
import {
  LISTING_CARD_SELECT,
  PUBLIC_LISTINGS_VIEW,
} from '../shared/services/listingCardQuery';
import { mapPublishedListingRows } from '../shared/services/listingCardMapper';
import { neighborhoodLabel } from '../shared/utils/neighborhoodLabel';
import { pageTitle } from '../shared/utils/pageTitle';
import { fetchAppShell } from './appShell';
import { withBrandPreview } from './brandPreview';
import {
  fetchLocalizedShell,
  fetchNotFoundShell,
  pageLanguage,
  plainRequest,
  withLanguage,
} from './discover';
import { previewWait } from './linkCrawler';
import { errorFields, log } from './log';
import { previewImage, shortenText, withPreview } from './preview';
import type { Env } from './types';

export const STUDIOS_PREFIX = '/studios/';

// What a person waits; a link preview crawler waits longer
export const STUDIO_TIMEOUT_MS = 1_000;

const STUDIO_PATH = /^\/studios\/([^/]+)\/*$/;
// Only the characters a slug can hold, so the value is safe in a PostgREST filter
const STUDIO_SLUG = /^[a-z0-9-]+$/;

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

// Decoded first, as the router does
export function matchStudioSlug(pathname: string): string | null {
  const segment = STUDIO_PATH.exec(pathname)?.[1];
  if (!segment) return null;
  try {
    const slug = decodeURIComponent(segment);
    return STUDIO_SLUG.test(slug) ? slug : null;
  } catch {
    return null;
  }
}

// The anon key, so RLS and column grants decide what can reach the HTML. Null is a Studio the public cannot see.
async function readStudio(
  env: StudioEnv,
  slug: string,
  now: Date,
  timeoutMs: number,
  fetcher: typeof fetch,
): Promise<{ studio: StudioRow; cover: string | null } | null> {
  const base = env.SUPABASE_URL.trim().replace(/\/+$/, '');
  const signal = AbortSignal.timeout(timeoutMs);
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

export async function handleStudioRequest(
  req: Request,
  env: StudioEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return fetchAppShell(req, env);
  }
  const { origin, pathname } = new URL(req.url);
  const slug = matchStudioSlug(pathname);
  const language = pageLanguage(req, env, ctx, fetcher);
  const shell = async () => fetchLocalizedShell(req, env, await language);
  const notFound = async () => fetchNotFoundShell(req, env, await language);
  // No Studio can have such an address, so no read is needed
  if (!slug) return notFound();
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return shell();

  const wait = previewWait(req, STUDIO_TIMEOUT_MS);
  try {
    let found;
    try {
      found = await readStudio(env, slug, new Date(), wait.timeoutMs, fetcher);
    } catch (error) {
      log('warn', 'studio preview skipped', {
        ...errorFields(error),
        ...wait,
      });
      return withBrandPreview(await shell(), req, await language);
    }
    if (!found) return await notFound();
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
      title: pageTitle(studio.name),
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
