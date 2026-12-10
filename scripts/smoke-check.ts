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

type Fetch = typeof fetch;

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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.argv[2] ?? process.env.SMOKE_URL;
  if (!url) {
    console.error('Usage: node scripts/smoke-check.ts <url>');
    process.exit(2);
  }
  const errors = await smokeCheck(url, {
    supabaseUrl: process.env.VITE_SUPABASE_URL,
    anonKey: process.env.VITE_SUPABASE_ANON_KEY,
  });
  for (const error of errors) console.error(`::error::${error}`);
  if (errors.length > 0) {
    console.error(
      `Smoke check failed for ${url}. The deploy is live. To roll back, run: bunx wrangler rollback --env ${process.env.WRANGLER_ENV ?? 'dev'}`,
    );
    process.exit(1);
  }
  console.log(`Smoke check passed for ${url}.`);
}
