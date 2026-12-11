import { mapPublishedListingRows } from '../src/services/listingCardMapper';
import {
  LISTING_HERO_SIZES,
  getActivityImageSrcSet,
} from '../src/utils/responsiveImage';
import { peekRows, plainRequest } from './discover';
import { errorFields, log } from './log';
import type { Env } from './types';

type ListingEnv = Pick<Env, 'ASSETS' | 'SUPABASE_URL' | 'SUPABASE_ANON_KEY'>;

export const LISTINGS_PREFIX = '/listings/';

const LISTING_PATH = /^\/listings\/([^/]+)\/?$/;

// The Worker also receives /listings/:slug/book and the like, which handleListingRequest hands to the assets.
// Only the detail page itself: /listings/:slug/book and the like have no hero.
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

// Same box and image attributes as PhotoCarousel's first photo, so Chrome counts it as the LCP element
// and the React-rendered copy (same size) does not replace it as a later candidate. React clears #root on mount.
export function buildHeroPlaceholder(url: string, alt: string): string {
  const srcSet = getActivityImageSrcSet(url);
  const set = srcSet
    ? ` srcset="${escapeAttr(srcSet)}" sizes="${escapeAttr(LISTING_HERO_SIZES)}"`
    : '';
  return `<div style="position:relative;height:300px;max-width:28rem;margin:0 auto;overflow:hidden;background:var(--ink)"><img src="${escapeAttr(url)}"${set} alt="${escapeAttr(alt)}" fetchpriority="high" width="1200" height="900" style="height:100%;width:100%;object-fit:cover"></div>`;
}

export async function handleListingRequest(
  req: Request,
  env: ListingEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const slug = matchListingSlug(new URL(req.url).pathname);
  if (
    !slug ||
    req.method !== 'GET' ||
    !env.SUPABASE_URL ||
    !env.SUPABASE_ANON_KEY
  ) {
    return env.ASSETS.fetch(req);
  }

  try {
    const rows = peekRows(env, ctx, fetcher);
    if (!rows) return env.ASSETS.fetch(req);
    const row = rows.find(
      (r) => (r as { slug?: unknown } | null)?.slug === slug,
    );
    if (!row) return env.ASSETS.fetch(req);
    const hero = mapPublishedListingRows([row], new Date())[0]?.images[0];
    if (!hero) return env.ASSETS.fetch(req);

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
        },
      })
      .transform(page);
    const headers = new Headers(rewritten.headers);
    headers.delete('etag');
    return new Response(rewritten.body, { status: rewritten.status, headers });
  } catch (error) {
    log('error', 'listing hero preload skipped', errorFields(error));
    return env.ASSETS.fetch(req);
  }
}
