import { fileURLToPath } from 'node:url';

export function findBundlePath(html: string): string | undefined {
  const match = /<script\b[^>]*\bsrc=["']([^"']+\.js)["']/i.exec(html);
  return match?.[1];
}

export function isSpaShell(html: string): boolean {
  return (
    /<div\s+id=["']root["']/i.test(html) && findBundlePath(html) !== undefined
  );
}

export function supabaseListingsUrl(supabaseUrl: string): string {
  return `${supabaseUrl.trim().replace(/\/+$/, '')}/rest/v1/listings?select=id&limit=1`;
}

export const MISSING_ASSET_PATH = '/assets/smoke-check-missing.js';

type Fetch = typeof fetch;

type ManifestIcon = { src?: unknown };

// A missing file outside the file folders falls back to the app HTML with status 200, so the status alone proves nothing.
function looksLikeHtml(contentType: string | null, body: string): boolean {
  return (
    /text\/html/i.test(contentType ?? '') ||
    /^\s*<(!doctype|html)\b/i.test(body)
  );
}

export function iconUrls(manifest: unknown, base: string): string[] {
  const icons = (manifest as { icons?: ManifestIcon[] } | null)?.icons;
  if (!Array.isArray(icons)) return [];
  return icons
    .map((icon) => (typeof icon?.src === 'string' ? icon.src : ''))
    .filter(Boolean)
    .map((src) => new URL(src, `${base}/`).href);
}

// The worker must be revalidated on every visit, or a bad one cannot be replaced (ADR 0015).
export function revalidatesEveryVisit(cacheControl: string | null): boolean {
  const value = (cacheControl ?? '').toLowerCase();
  return /\bno-cache\b|\bno-store\b|\bmax-age=0\b/.test(value);
}

// Errors never include the anon key: they end up in public CI logs.
export async function smokeCheck(
  baseUrl: string,
  env: { supabaseUrl?: string; anonKey?: string },
  doFetch: Fetch = fetch,
): Promise<string[]> {
  const errors: string[] = [];
  const base = baseUrl.trim().replace(/\/+$/, '');
  const get = async (url: string, init?: RequestInit) => {
    try {
      return await doFetch(url, { ...init, redirect: 'follow' });
    } catch (error) {
      errors.push(`${url} could not be reached: ${(error as Error).message}`);
      return undefined;
    }
  };

  const home = await get(`${base}/`);
  if (home) {
    const html = await home.text();
    if (home.status !== 200) {
      errors.push(`/ returned ${home.status}, expected 200.`);
    } else if (!isSpaShell(html)) {
      errors.push('/ did not return the app HTML with a JS bundle.');
    } else {
      const bundle = await get(new URL(findBundlePath(html)!, `${base}/`).href);
      if (bundle && bundle.status !== 200) {
        errors.push(`JS bundle returned ${bundle.status}, expected 200.`);
      }
    }
  }

  const deep = await get(`${base}/discover`);
  if (deep) {
    const html = await deep.text();
    if (deep.status !== 200 || !isSpaShell(html)) {
      errors.push(`/discover did not return the app (status ${deep.status}).`);
    }
  }

  // A 200 or a cached answer here breaks the app in every browser that opens it during a deploy (#613)
  const missing = await get(`${base}${MISSING_ASSET_PATH}`);
  if (missing) {
    const cache = missing.headers.get('cache-control');
    if (missing.status !== 404) {
      errors.push(`A missing asset returned ${missing.status}, expected 404.`);
    } else if (!/\bno-store\b/i.test(cache ?? '')) {
      errors.push(
        `A missing asset has Cache-Control "${cache ?? 'none'}", expected no-store.`,
      );
    }
  }

  const manifest = await get(`${base}/manifest.webmanifest`);
  if (manifest) {
    const body = await manifest.text();
    const type = manifest.headers.get('content-type');
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
    if (manifest.status !== 200) {
      errors.push(
        `/manifest.webmanifest returned ${manifest.status}, expected 200.`,
      );
    } else if (looksLikeHtml(type, body) || parsed === null) {
      errors.push('/manifest.webmanifest did not return a JSON manifest.');
    } else if (!/json/i.test(type ?? '')) {
      errors.push(
        `/manifest.webmanifest has content type ${type ?? 'none'}, expected JSON.`,
      );
    } else {
      const urls = iconUrls(parsed, base);
      if (urls.length === 0) {
        errors.push('/manifest.webmanifest lists no icons.');
      }
      for (const url of urls) {
        const icon = await get(url);
        if (!icon) continue;
        const iconType = icon.headers.get('content-type') ?? '';
        if (icon.status !== 200) {
          errors.push(`Icon ${url} returned ${icon.status}, expected 200.`);
        } else if (!/^image\//i.test(iconType)) {
          errors.push(
            `Icon ${url} has content type ${iconType || 'none'}, expected an image.`,
          );
        }
      }
    }
  }

  const worker = await get(`${base}/sw.js`);
  if (worker) {
    const body = await worker.text();
    const type = worker.headers.get('content-type');
    if (worker.status !== 200) {
      errors.push(`/sw.js returned ${worker.status}, expected 200.`);
    } else if (looksLikeHtml(type, body)) {
      errors.push('/sw.js returned the app HTML, not the worker file.');
    } else if (!/javascript/i.test(type ?? '')) {
      errors.push(
        `/sw.js has content type ${type ?? 'none'}, expected JavaScript.`,
      );
    } else if (!revalidatesEveryVisit(worker.headers.get('cache-control'))) {
      errors.push(
        `/sw.js has Cache-Control "${worker.headers.get('cache-control') ?? 'none'}", expected no-cache.`,
      );
    }
  }

  if (!env.supabaseUrl?.trim() || !env.anonKey?.trim()) {
    errors.push('VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is not set.');
  } else {
    const rest = await get(supabaseListingsUrl(env.supabaseUrl), {
      headers: {
        apikey: env.anonKey.trim(),
        Authorization: `Bearer ${env.anonKey.trim()}`,
      },
    });
    if (rest && rest.status !== 200) {
      errors.push(
        `Supabase listings read returned ${rest.status}, expected 200.`,
      );
    }
  }
  return errors;
}

// Right after a deploy some Cloudflare locations still miss the new files, so only a failure that stays is real (#628)
export async function retryUntilHealthy(
  check: () => Promise<string[]>,
  {
    retryForMs = 60_000,
    waitMs = 5_000,
    now = Date.now,
    sleep = (ms: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, ms)),
    log = console.log,
  } = {},
): Promise<string[]> {
  const deadline = now() + retryForMs;
  for (;;) {
    const errors = await check();
    if (errors.length === 0 || now() + waitMs > deadline) return errors;
    log(`Not healthy yet, trying again: ${errors.join(' ')}`);
    await sleep(waitMs);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.argv[2] ?? process.env.SMOKE_URL;
  if (!url) {
    console.error('Usage: node scripts/smoke-check.ts <url>');
    process.exit(2);
  }
  const errors = await retryUntilHealthy(() =>
    smokeCheck(url, {
      supabaseUrl: process.env.VITE_SUPABASE_URL,
      anonKey: process.env.VITE_SUPABASE_ANON_KEY,
    }),
  );
  for (const error of errors) console.error(`::error::${error}`);
  if (errors.length > 0) {
    console.error(
      `Smoke check failed for ${url}. The deploy is live. To roll back, run: bunx wrangler rollback --env ${process.env.WRANGLER_ENV ?? 'dev'}`,
    );
    process.exit(1);
  }
  console.log(`Smoke check passed for ${url}.`);
}
