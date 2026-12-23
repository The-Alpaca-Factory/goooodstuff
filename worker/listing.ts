import { mapPublishedListingRows } from '../src/services/listingCardMapper';
import {
  LISTING_HERO_SIZES,
  getActivityImageSrcSet,
} from '../src/utils/responsiveImage';
import { INJECTED_LISTING_HERO_ELEMENT_ID } from '../src/services/listingCardQuery';
import { fetchAppShell } from './appShell';
import {
  fetchLocalizedShell,
  pageLanguage,
  peekRows,
  plainRequest,
  serializeForScript,
  withLanguage,
} from './discover';
import { errorFields, log } from './log';
import type { Env } from './types';

type ListingEnv = Pick<
  Env,
  | 'ASSETS'
  | 'SUPABASE_URL'
  | 'SUPABASE_ANON_KEY'
  | 'POSTHOG_KEY'
  | 'ENVIRONMENT'
  | 'FLAG_OVERRIDES'
>;

export const LISTINGS_PREFIX = '/listings/';

const LISTING_PATH = /^\/listings\/([^/]+)\/?$/;

// Only the detail page has a hero; /listings/:slug/book and the like get the plain app.
export function matchListingSlug(pathname: string): string | null {
  const match = LISTING_PATH.exec(pathname);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// srcset and sizes mirror PhotoCarousel's first image; an upload has no srcset, so the plain href is preloaded.
export function buildHeroPreload(url: string): string {
  const srcSet = getActivityImageSrcSet(url);
  const set = srcSet
    ? ` imagesrcset="${escapeAttr(srcSet)}" imagesizes="${escapeAttr(LISTING_HERO_SIZES)}"`
    : '';
  return `<link rel="preload" as="image" href="${escapeAttr(url)}"${set} fetchpriority="high">`;
}

// Copy of ListingHeroPlaceholder (src/components/listing/ListingHeroImage.tsx): inline styles because the Tailwind classes are not in the HTML.
// BASE_URL is always '/' in the Worker, so nothing here adds a base path.
export function buildHeroPlaceholder(url: string, alt: string): string {
  const srcSet = getActivityImageSrcSet(url);
  const set = srcSet
    ? ` srcset="${escapeAttr(srcSet)}" sizes="${escapeAttr(LISTING_HERO_SIZES)}"`
    : '';
  return `<div style="position:relative;aspect-ratio:4/5;width:100%;max-width:28rem;margin:0 auto;overflow:hidden;background:var(--ink)"><img src="${escapeAttr(url)}"${set} alt="${escapeAttr(alt)}" fetchpriority="high" width="1200" height="1500" style="height:100%;width:100%;object-fit:cover"></div>`;
}

export function buildHeroData(slug: string, url: string, alt: string): string {
  return `<script type="application/json" id="${INJECTED_LISTING_HERO_ELEMENT_ID}">${serializeForScript({ slug, url, alt })}</script>`;
}

export async function handleListingRequest(
  req: Request,
  env: ListingEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'GET') return fetchAppShell(req, env);
  const language = await pageLanguage(req, env, ctx, fetcher);
  const shell = () => fetchLocalizedShell(req, env, language);
  const slug = matchListingSlug(new URL(req.url).pathname);
  if (!slug || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return shell();

  try {
    const rows = peekRows(env, ctx, fetcher);
    if (!rows) return shell();
    const row = rows.find(
      (r) => (r as { slug?: unknown } | null)?.slug === slug,
    );
    if (!row) return shell();
    const hero = mapPublishedListingRows([row], new Date())[0]?.images[0];
    if (!hero) return shell();

    const page = await env.ASSETS.fetch(plainRequest(req));
    if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) {
      return page;
    }
    const rewritten = new HTMLRewriter()
      .on('head', {
        element(el) {
          el.append(buildHeroPreload(hero.url), { html: true });
        },
      })
      .on('div#root', {
        element(el) {
          el.setInnerContent(buildHeroPlaceholder(hero.url, hero.alt), {
            html: true,
          });
          el.after(buildHeroData(slug, hero.url, hero.alt), { html: true });
        },
      })
      .transform(withLanguage(page, language));
    const headers = new Headers(rewritten.headers);
    headers.delete('etag');
    return new Response(rewritten.body, { status: rewritten.status, headers });
  } catch (error) {
    log('error', 'listing hero preload skipped', errorFields(error));
    return shell();
  }
}
