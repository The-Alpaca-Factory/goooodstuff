import { mapPublishedListingRows } from '../src/services/listingCardMapper';
import {
  INJECTED_LISTINGS_ELEMENT_ID,
  PUBLIC_LISTINGS_VIEW,
  buildDiscoverListingsParams,
} from '../src/services/listingCardQuery';
import { appShellUrl, fetchAppShell } from './appShell';
import { renderDiscoverFirstScreen } from './discoverMarkup';
import { errorFields, log } from './log';
import type { Env } from './types';

export const DISCOVER_PATH = '/discover';
export const LISTINGS_TTL_MS = 60_000;
export const LISTINGS_TIMEOUT_MS = 300;
export const LISTINGS_MAX_STALE_MS = 10 * 60_000;
const UPSTREAM_TIMEOUT_MS = 3_000;

type DiscoverEnv = Pick<
  Env,
  'ASSETS' | 'SUPABASE_URL' | 'SUPABASE_ANON_KEY' | 'DISCOVER_TTL_MS'
>;

function listingsTtlMs(env: DiscoverEnv): number {
  const ttl = Number(env.DISCOVER_TTL_MS);
  return Number.isFinite(ttl) && ttl > 0 ? ttl : LISTINGS_TTL_MS;
}

interface Stored {
  key: string;
  rows: unknown[];
  fetchedAt: number;
}

// Per isolate: Cache API calls are no-ops on workers.dev, so this also keeps dev from refetching every request.
let memory: Stored | null = null;
let refreshing = false;

export function resetDiscoverCache(): void {
  memory = null;
  refreshing = false;
}

function cacheRequest(key: string): Request {
  return new Request(
    `https://listings-cache.invalid/discover?src=${encodeURIComponent(key)}`,
  );
}

function edgeCache(): Cache | null {
  return typeof caches === 'undefined' ? null : caches.default;
}

async function fetchRows(
  env: DiscoverEnv,
  fetcher: typeof fetch,
): Promise<unknown[] | null> {
  const base = env.SUPABASE_URL.trim().replace(/\/+$/, '');
  const params = buildDiscoverListingsParams(new Date());
  try {
    const res = await fetcher(
      `${base}/rest/v1/${PUBLIC_LISTINGS_VIEW}?${params}`,
      {
        headers: {
          apikey: env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      },
    );
    if (!res.ok) return null;
    const rows: unknown = await res.json();
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

async function readEdgeCache(key: string): Promise<unknown[] | null> {
  try {
    const hit = await edgeCache()?.match(cacheRequest(key));
    if (!hit) return null;
    const rows: unknown = await hit.json();
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

async function writeEdgeCache(
  key: string,
  rows: unknown[],
  ttlMs: number,
): Promise<void> {
  try {
    await edgeCache()?.put(
      cacheRequest(key),
      new Response(JSON.stringify(rows), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${Math.ceil(ttlMs / 1000)}`,
        },
      }),
    );
  } catch {
    // The edge cache is an optimization only.
  }
}

async function refreshRows(
  env: DiscoverEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch,
): Promise<unknown[] | null> {
  const key = env.SUPABASE_URL;
  const rows = (await readEdgeCache(key)) ?? (await fetchRows(env, fetcher));
  if (rows) {
    memory = { key, rows, fetchedAt: Date.now() };
    ctx.waitUntil(writeEdgeCache(key, rows, listingsTtlMs(env)));
  }
  return rows;
}

// Fresh rows are served as they are; stale ones are served at once while a refresh runs in the background.
async function loadRows(
  env: DiscoverEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch,
): Promise<unknown[] | null> {
  const ttl = listingsTtlMs(env);
  const age =
    memory && memory.key === env.SUPABASE_URL
      ? Date.now() - memory.fetchedAt
      : Infinity;
  if (memory && age < ttl) return memory.rows;

  if (memory && age < ttl + LISTINGS_MAX_STALE_MS) {
    if (!refreshing) {
      refreshing = true;
      ctx.waitUntil(
        refreshRows(env, ctx, fetcher).finally(() => {
          refreshing = false;
        }),
      );
    }
    return memory.rows;
  }

  // No usable rows: wait up to the timeout. The request keeps running, so the next visit finds the rows in memory.
  const pending = refreshRows(env, ctx, fetcher);
  ctx.waitUntil(pending);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), LISTINGS_TIMEOUT_MS);
  });
  try {
    return await Promise.race([pending, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// Rows already in memory, never waiting on Supabase: an empty cache starts a background refresh and returns null.
export function peekRows(
  env: DiscoverEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): unknown[] | null {
  const ttl = listingsTtlMs(env);
  const age =
    memory && memory.key === env.SUPABASE_URL
      ? Date.now() - memory.fetchedAt
      : Infinity;
  if (memory && age < ttl) return memory.rows;
  if (refreshing)
    return age < ttl + LISTINGS_MAX_STALE_MS ? memory!.rows : null;
  refreshing = true;
  ctx.waitUntil(
    refreshRows(env, ctx, fetcher).finally(() => {
      refreshing = false;
    }),
  );
  return memory && age < ttl + LISTINGS_MAX_STALE_MS ? memory.rows : null;
}

// `<` and friends are escaped so a title such as "</script>" cannot end the data block.
const SCRIPT_UNSAFE = new RegExp('[<>&\\u2028\\u2029]', 'g');

export function serializeForScript(value: unknown): string {
  return JSON.stringify(value).replace(
    SCRIPT_UNSAFE,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

export function plainRequest(req: Request): Request {
  const headers = new Headers(req.headers);
  // A 304 for the plain page must not stand in for the page with listings.
  for (const name of ['if-none-match', 'if-modified-since', 'range']) {
    headers.delete(name);
  }
  return new Request(appShellUrl(req), { method: 'GET', headers });
}

export async function handleDiscoverRequest(
  req: Request,
  env: DiscoverEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'GET' || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return fetchAppShell(req, env);
  }

  let page: Response;
  let rows: unknown[] | null;
  try {
    [page, rows] = await Promise.all([
      env.ASSETS.fetch(plainRequest(req)),
      loadRows(env, ctx, fetcher),
    ]);
  } catch (error) {
    log('error', 'discover first screen skipped', {
      reason: 'load_error',
      ...errorFields(error),
    });
    return fetchAppShell(req, env);
  }

  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) {
    return page;
  }
  if (!rows) {
    log('warn', 'discover first screen skipped', { reason: 'no_rows' });
    return page;
  }

  let markup: string;
  try {
    const listings = mapPublishedListingRows(rows, new Date());
    if (listings.length === 0) return page;
    markup = renderDiscoverFirstScreen(listings);
  } catch (error) {
    log('error', 'discover first screen skipped', {
      reason: 'render_error',
      ...errorFields(error),
    });
    return page;
  }

  const data = `<script type="application/json" id="${INJECTED_LISTINGS_ELEMENT_ID}">${serializeForScript(rows)}</script>`;
  const rewritten = new HTMLRewriter()
    .on('script[data-early-listings]', {
      element(el) {
        el.remove();
      },
    })
    .on('div#root', {
      element(el) {
        el.setInnerContent(markup, { html: true });
        el.after(data, { html: true });
      },
    })
    .transform(page);

  const headers = new Headers(rewritten.headers);
  headers.delete('etag');
  headers.set('x-first-screen', 'worker');
  return new Response(rewritten.body, { status: rewritten.status, headers });
}
