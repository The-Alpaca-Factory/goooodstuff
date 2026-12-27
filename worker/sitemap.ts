import { PUBLIC_LISTINGS_VIEW } from '../shared/services/listingCardQuery';
import { isPubliclyVisibleListingRow } from '../shared/services/listingCardMapper';
import { getListingPath } from '../shared/utils/navigation';
import { DISCOVER_PATH } from './discover';
import { errorFields, log } from './log';
import { STUDIOS_PREFIX } from './studio';
import type { Env } from './types';

export const SITEMAP_PATH = '/sitemap.xml';
export const ROBOTS_PATH = '/robots.txt';

// For the whole read, all pages together
export const SITEMAP_TIMEOUT_MS = 10_000;
// The most rows the API returns for one request
const PAGE_SIZE = 1000;

type SitemapEnv = Pick<Env, 'SUPABASE_URL' | 'SUPABASE_ANON_KEY'>;

type ListingRow = Parameters<typeof isPubliclyVisibleListingRow>[0] & {
  id: string;
  slug: string;
};

interface StudioRow {
  id: string;
  slug: string;
}

// Pages by the last id, so a row added or removed during the read cannot shift another one out.
// Ends only on an empty page: the server may return fewer rows than asked.
async function readAll<Row extends { id: string }>(
  env: SitemapEnv,
  table: string,
  select: string,
  signal: AbortSignal,
  fetcher: typeof fetch,
): Promise<Row[]> {
  const base = env.SUPABASE_URL.trim().replace(/\/+$/, '');
  const rows: Row[] = [];
  for (;;) {
    const params = new URLSearchParams({
      select,
      order: 'id.asc',
      limit: String(PAGE_SIZE),
    });
    const last = rows.at(-1);
    if (last) params.set('id', `gt.${last.id}`);
    const res = await fetcher(`${base}/rest/v1/${table}?${params}`, {
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        Accept: 'application/json',
      },
      signal,
    });
    if (!res.ok) throw new Error(`${table} read returned ${res.status}`);
    const page: unknown = await res.json();
    if (!Array.isArray(page)) throw new Error(`${table} read returned no list`);
    if (page.length === 0) return rows;
    rows.push(...(page as Row[]));
  }
}

// The anon key, so RLS decides what is public, as on the pages themselves
async function readPaths(
  env: SitemapEnv,
  fetcher: typeof fetch,
): Promise<string[]> {
  const signal = AbortSignal.timeout(SITEMAP_TIMEOUT_MS);
  const [listings, studios] = await Promise.all([
    readAll<ListingRow>(
      env,
      PUBLIC_LISTINGS_VIEW,
      'id,slug,status,price,pricing_options,studio:studios!inner(verification_status)',
      signal,
      fetcher,
    ),
    readAll<StudioRow>(env, 'studios', 'id,slug', signal, fetcher),
  ]);
  return [
    DISCOVER_PATH,
    ...listings
      .filter(isPubliclyVisibleListingRow)
      .map((listing) => getListingPath(listing.slug)),
    ...studios.map(
      (studio) => `${STUDIOS_PREFIX}${encodeURIComponent(studio.slug)}`,
    ),
  ];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildSitemap(origin: string, paths: string[]): string {
  const urls = paths
    .map((path) => `<url><loc>${escapeXml(origin + path)}</loc></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function answer(
  status: number,
  body: string,
  type: string,
  cache: string,
): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': type,
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function handleSitemapRequest(
  req: Request,
  env: SitemapEnv,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const plain = 'text/plain; charset=utf-8';
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return answer(405, 'Method not allowed', plain, 'no-store');
  }
  // An error and never a short list: a crawler would take a short list as the whole site
  try {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
      throw new Error('Supabase is not configured');
    }
    const paths = await readPaths(env, fetcher);
    return answer(
      200,
      buildSitemap(new URL(req.url).origin, paths),
      'application/xml; charset=utf-8',
      'public, max-age=3600',
    );
  } catch (error) {
    log('error', 'sitemap failed', errorFields(error));
    return answer(503, 'Sitemap not available', plain, 'no-store');
  }
}

// The rules stay in public/robots.txt; a sitemap line needs a full address, so it is added here
export async function handleRobotsTxtRequest(
  req: Request,
  env: Pick<Env, 'ASSETS'>,
): Promise<Response> {
  const url = new URL(ROBOTS_PATH, req.url);
  const file = await env.ASSETS.fetch(new Request(url));
  if (!file.ok) return file;
  const headers = new Headers(file.headers);
  headers.delete('etag');
  headers.delete('content-length');
  const rules = (await file.text()).trimEnd();
  return new Response(
    `${rules}\n\nSitemap: ${new URL(SITEMAP_PATH, url).href}\n`,
    { status: file.status, headers },
  );
}
