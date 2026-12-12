import { jsonResponse } from './http';
import { errorFields, log } from './log';
import type { Env } from './types';

const SUPABASE_TIMEOUT_MS = 5000;

// One cheap read through the anon key, so a paused free-plan Supabase project fails the check. The body carries no personal data.
export async function handleHealthRequest(
  env: Env,
  doFetch: typeof fetch = fetch,
): Promise<Response> {
  const release = env.RELEASE ?? 'unknown';
  let ok = false;
  if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
    try {
      const url = `${env.SUPABASE_URL.trim().replace(/\/+$/, '')}/rest/v1/listings?select=id&limit=1`;
      const res = await doFetch(url, {
        headers: {
          apikey: env.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
        },
        signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
      });
      ok = res.ok;
      if (!ok) log('error', 'health check failed', { status: res.status });
    } catch (error) {
      log('error', 'health check failed', errorFields(error));
    }
  }
  return ok
    ? jsonResponse({ status: 'ok', release }, 200)
    : jsonResponse({ status: 'unavailable', release }, 503);
}
