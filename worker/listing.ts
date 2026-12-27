import type { Language } from '../shared/i18n/language';
import enCommon from '../shared/i18n/locales/en/common';
import thCommon from '../shared/i18n/locales/th/common';
import {
  mapPublishedListingRows,
  type DbListingCardRow,
} from '../shared/services/listingCardMapper';
import {
  INJECTED_LISTING_HERO_ELEMENT_ID,
  LISTING_CARD_COLUMNS,
  PUBLIC_LISTINGS_VIEW,
} from '../shared/services/listingCardQuery';
import type { Listing } from '../shared/types';
import { formatListingPriceLabel } from '../shared/utils/format';
import { getListingPath } from '../shared/utils/navigation';
import { neighborhoodLabel } from '../shared/utils/neighborhoodLabel';
import { pageTitle } from '../shared/utils/pageTitle';
import {
  LISTING_HERO_SIZES,
  getActivityImageSrcSet,
} from '../shared/utils/responsiveImage';
import { isAppRoute } from './appRoutes';
import { asNotFound, fetchAppShell } from './appShell';
import { withBrandPreview } from './brandPreview';
import {
  fetchLocalizedShell,
  fetchNotFoundShell,
  pageLanguage,
  plainRequest,
  serializeForScript,
  withLanguage,
} from './discover';
import { previewWait } from './linkCrawler';
import { errorFields, log } from './log';
import {
  previewImage,
  shortenText,
  withPreview,
  type PagePreview,
} from './preview';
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

// What a person waits; a link preview crawler waits longer
export const LISTING_TIMEOUT_MS = 1_000;

const LISTING_PATH = /^\/listings\/([^/]+?)(\/book)?\/?$/;

const PICK_A_DATE: Record<Language, string> = {
  en: 'Pick a date',
  th: 'เลือกวันที่',
};

// The detail page and the date step have a card; /review and /pay get the plain app.
export function matchListingPath(
  pathname: string,
): { slug: string; dateStep: boolean } | null {
  const match = LISTING_PATH.exec(pathname);
  if (!match) return null;
  try {
    return { slug: decodeURIComponent(match[1]), dateStep: Boolean(match[2]) };
  } catch {
    return null;
  }
}

// The anon key and the public view, so RLS decides what can reach the HTML. Null is a Listing the public cannot see.
async function readListing(
  env: ListingEnv,
  slug: string,
  timeoutMs: number,
  fetcher: typeof fetch,
): Promise<{ listing: Listing; cover: string | null } | null> {
  const base = env.SUPABASE_URL.trim().replace(/\/+$/, '');
  const params = new URLSearchParams({
    select: LISTING_CARD_COLUMNS.replace(/\s+/g, ''),
    // Trimmed as the app trims it
    slug: `eq.${slug.trim()}`,
  });
  const res = await fetcher(
    `${base}/rest/v1/${PUBLIC_LISTINGS_VIEW}?${params}`,
    {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(timeoutMs),
    },
  );
  if (!res.ok) throw new Error(`listing read returned ${res.status}`);
  const rows = (await res.json()) as DbListingCardRow[];
  const listing = mapPublishedListingRows(rows, new Date())[0];
  if (!listing) return null;
  // The mapper gives a Listing with no photo a preset one, which is not its cover
  const images = rows[0].images;
  const hasPhoto =
    Array.isArray(images) &&
    images.some((image) => {
      const url = (image as { url?: unknown } | null)?.url;
      return typeof url === 'string' && url.trim() !== '';
    });
  return { listing, cover: hasPhoto ? (listing.images[0]?.url ?? null) : null };
}

export function listingPreview(
  { listing, cover }: { listing: Listing; cover: string | null },
  dateStep: boolean,
  origin: string,
  language: Language,
): PagePreview {
  const price = formatListingPriceLabel(listing, language);
  const neighborhood = neighborhoodLabel(
    listing.neighborhood?.trim() ?? '',
    (language === 'th' ? thCommon : enCommon).neighborhood,
  );
  const parts = dateStep
    ? [PICK_A_DATE[language], price, neighborhood]
    : [price, neighborhood, listing.tagline?.trim()];
  return {
    title: pageTitle(listing.title),
    description: shortenText(parts.filter(Boolean).join(' · ')),
    url: new URL(
      getListingPath(listing.slug, dateStep ? 'book' : undefined),
      origin,
    ).href,
    ...previewImage(cover, origin),
  };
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

function withHero(page: Response, slug: string, listing: Listing): Response {
  const hero = listing.images[0];
  if (!hero) return page;
  return new HTMLRewriter()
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
    .transform(page);
}

export async function handleListingRequest(
  req: Request,
  env: ListingEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return fetchAppShell(req, env);
  }
  const { origin, pathname } = new URL(req.url);
  const match = matchListingPath(pathname);
  const language = pageLanguage(req, env, ctx, fetcher);
  if (!match) {
    // A card path with no slug has an encoding that names no Listing
    return isAppRoute(pathname) && !LISTING_PATH.test(pathname)
      ? fetchLocalizedShell(req, env, await language)
      : fetchNotFoundShell(req, env, await language);
  }
  const { slug, dateStep } = match;

  const wait = previewWait(req, LISTING_TIMEOUT_MS);
  // Undefined is a read that gave no answer, so it can never make a 404
  const read =
    env.SUPABASE_URL && env.SUPABASE_ANON_KEY
      ? readListing(env, slug, wait.timeoutMs, fetcher).catch(
          (error: unknown) => {
            log('warn', 'listing preview skipped', {
              ...errorFields(error),
              ...wait,
            });
            return undefined;
          },
        )
      : undefined;
  const [page, lang, found] = await Promise.all([
    env.ASSETS.fetch(plainRequest(req)),
    language,
    read,
  ]);
  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) {
    return page;
  }

  const status = (res: Response) => (found === null ? asNotFound(res) : res);
  try {
    const localized = withLanguage(page, lang);
    if (!found) return status(withBrandPreview(localized, req, lang));
    return withPreview(
      dateStep ? localized : withHero(localized, slug, found.listing),
      listingPreview(found, dateStep, origin, lang),
    );
  } catch (error) {
    log('error', 'listing preview skipped', errorFields(error));
    return status(await fetchLocalizedShell(req, env, lang));
  }
}
