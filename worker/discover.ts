import {
  parseAcceptLanguage,
  readLanguageCookie,
  resolveLanguage,
  type Language,
} from '../shared/i18n/language';
import { mapPublishedListingRows } from '../shared/services/listingCardMapper';
import {
  INJECTED_LISTINGS_ELEMENT_ID,
  PUBLIC_LISTINGS_VIEW,
  buildDiscoverListingsParams,
} from '../shared/services/listingCardQuery';
import { appShellUrl, asNotFound, fetchAppShell } from './appShell';
import { withBrandPreview } from './brandPreview';
import { renderDiscoverFirstScreen } from './discoverMarkup';
import { ANONYMOUS_DISTINCT_ID, evaluateFlags } from './featureFlags';
import { errorFields, log } from './log';
import type { Env } from './types';

export const DISCOVER_PATH = '/discover';
export const LISTINGS_TTL_MS = 60_000;
// The page start is already sent, but the app starts only after the last byte, so the wait has a limit.
export const LISTINGS_TIMEOUT_MS = 1_500;
export const LANGUAGE_TIMEOUT_MS = 300;
export const LISTINGS_MAX_STALE_MS = 10 * 60_000;
const UPSTREAM_TIMEOUT_MS = 3_000;

type DiscoverEnv = Pick<
  Env,
  | 'ASSETS'
  | 'SUPABASE_URL'
  | 'SUPABASE_ANON_KEY'
  | 'DISCOVER_TTL_MS'
  | 'POSTHOG_KEY'
  | 'ENVIRONMENT'
  | 'FLAG_OVERRIDES'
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

// The flag is read only for a Thai reader. A page request has no User, so it asks as anonymous.
// Off or slow means English, and a slow answer still fills the flag cache for the next visit.
export async function pageLanguage(
  req: Request,
  env: DiscoverEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch,
): Promise<Language> {
  const wanted = resolveLanguage(
    readLanguageCookie(req.headers.get('cookie') ?? ''),
    parseAcceptLanguage(req.headers.get('accept-language')),
  );
  if (wanted === 'en') return 'en';
  const flags = evaluateFlags(env as Env, ctx, ANONYMOUS_DISTINCT_ID, {
    fetch: fetcher,
  });
  ctx.waitUntil(flags);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), LANGUAGE_TIMEOUT_MS);
  });
  try {
    const answer = await Promise.race([flags, timeout]);
    return answer?.['thai-language'] ? wanted : 'en';
  } catch {
    return 'en';
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// Both languages can answer this address, so a cache must not give one reader the other's page.
function varied(page: Response): Response {
  const res = new Response(page.body, page);
  res.headers.append('Vary', 'Cookie, Accept-Language');
  return res;
}

// index.html says "en", so only Thai needs a change.
export function withLanguage(page: Response, language: Language): Response {
  if (language === 'en') return varied(page);
  const rewritten = new HTMLRewriter()
    .on('html', {
      element(el) {
        el.setAttribute('lang', language);
      },
    })
    .transform(page);
  const headers = new Headers(rewritten.headers);
  headers.delete('etag');
  return varied(
    new Response(rewritten.body, { status: rewritten.status, headers }),
  );
}

// The app shell for a page with no first screen of its own, with `<html lang>` set for the reader.
export async function fetchLocalizedShell(
  req: Request,
  env: Pick<Env, 'ASSETS'>,
  language: Language,
): Promise<Response> {
  if (language === 'en') return varied(await fetchAppShell(req, env));
  const page = await env.ASSETS.fetch(plainRequest(req));
  return page.ok && page.headers.get('content-type')?.includes('text/html')
    ? withLanguage(page, language)
    : page;
}

// No conditional headers: a 304 would keep the browser on an older 200 answer.
export async function fetchNotFoundShell(
  req: Request,
  env: Pick<Env, 'ASSETS'>,
  language: Language,
): Promise<Response> {
  const page = await env.ASSETS.fetch(plainRequest(req));
  return asNotFound(withLanguage(page, language));
}

export async function handleRootRequest(
  req: Request,
  env: DiscoverEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'GET') return fetchAppShell(req, env);
  // The service worker saves this address as its offline shell, so that answer has no language and no Vary (ADR 0020).
  // Its fetch asks for */*, as some preview crawlers do, and a page load asks for text/html.
  // Accept rather than Sec-Fetch-Mode, which older Safari does not send.
  const isPageLoad = req.headers.get('accept')?.includes('text/html');
  if (!isPageLoad) {
    const plain = await env.ASSETS.fetch(plainRequest(req));
    return withBrandPreview(plain, req, 'en');
  }
  const [shell, language] = await Promise.all([
    env.ASSETS.fetch(plainRequest(req)),
    pageLanguage(req, env, ctx, fetcher),
  ]);
  if (!shell.ok || !shell.headers.get('content-type')?.includes('text/html')) {
    return shell;
  }
  const page = withBrandPreview(withLanguage(shell, language), req, language);
  const res = new Response(page.body, page);
  res.headers.append('Vary', 'Accept');
  return res;
}

const ROOT_OPEN = '<div id="root">';
const EMPTY_ROOT = `${ROOT_OPEN}</div>`;
const EARLY_SCRIPT = /<script data-early-listings>[\s\S]*?<\/script>/;

// The cards and their rows, or null for the plain page
function firstScreen(
  rows: unknown[] | null,
  language: Language,
): { markup: string; data: string } | null {
  if (!rows) {
    log('warn', 'discover first screen skipped', { reason: 'no_rows' });
    return null;
  }
  try {
    const listings = mapPublishedListingRows(rows, new Date());
    if (listings.length === 0) return null;
    return {
      markup: renderDiscoverFirstScreen(listings, language),
      data: `<script type="application/json" id="${INJECTED_LISTINGS_ELEMENT_ID}">${serializeForScript(rows)}</script>`,
    };
  } catch (error) {
    log('error', 'discover first screen skipped', {
      reason: 'render_error',
      ...errorFields(error),
    });
    return null;
  }
}

// Sends the page up to #root at once, so the browser loads the CSS and JS while the rows are on their way.
// Not HTMLRewriter: it holds the page start back until an async handler ends.
async function streamFirstScreen(
  shell: Response,
  pendingRows: Promise<unknown[] | null>,
  language: Language,
): Promise<Response> {
  const html = await shell.text();
  const headers = new Headers(shell.headers);
  headers.delete('etag');
  headers.delete('content-length');
  const init = { status: shell.status, headers };

  // Without cards the script moves behind #root, so the browser never reads the rows twice
  const earlyScript = EARLY_SCRIPT.exec(html)?.[0] ?? '';
  const page = html.replace(EARLY_SCRIPT, '');
  const root = page.indexOf(EMPTY_ROOT);
  if (root === -1) {
    log('error', 'discover first screen skipped', { reason: 'no_root' });
    return new Response(html, init);
  }
  const start = page.slice(0, root + ROOT_OPEN.length);
  const end = page.slice(root + EMPTY_ROOT.length);

  const encoder = new TextEncoder();
  let started = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!started) {
        started = true;
        controller.enqueue(encoder.encode(start));
        return;
      }
      const screen = firstScreen(await pendingRows, language);
      controller.enqueue(
        encoder.encode(
          `${screen?.markup ?? ''}</div>${screen?.data ?? earlyScript}${end}`,
        ),
      );
      controller.close();
    },
  });
  return new Response(body, init);
}

export async function handleDiscoverRequest(
  req: Request,
  env: DiscoverEnv,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (req.method !== 'GET') return fetchAppShell(req, env);
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    const plain = await env.ASSETS.fetch(plainRequest(req));
    return withBrandPreview(plain, req, 'en');
  }

  const rows = loadRows(env, ctx, fetcher).catch((error: unknown) => {
    log('error', 'discover listings failed', errorFields(error));
    return null;
  });
  let page: Response;
  let language: Language;
  try {
    [page, language] = await Promise.all([
      env.ASSETS.fetch(plainRequest(req)),
      pageLanguage(req, env, ctx, fetcher),
    ]);
  } catch (error) {
    log('error', 'discover first screen skipped', {
      reason: 'load_error',
      ...errorFields(error),
    });
    return withBrandPreview(
      await env.ASSETS.fetch(plainRequest(req)),
      req,
      'en',
    );
  }

  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) {
    return page;
  }
  return streamFirstScreen(
    withBrandPreview(withLanguage(page, language), req, language),
    rows,
    language,
  );
}
