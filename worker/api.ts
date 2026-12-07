import { createClient } from '@supabase/supabase-js';
import { readBearerToken, verifyAccessToken } from './auth';
import { jsonResponse, MAX_BODY_BYTES } from './http';
import { log } from './log';
import { handleBookingLifecycle } from './routes/bookingLifecycle';
import { handleHostVerification } from './routes/hostVerification';
import type { Env, RouteContext } from './types';

const ROUTES: Record<
  string,
  (req: Request, ctx: RouteContext) => Promise<Response>
> = {
  '/api/notify/host-verification': handleHostVerification,
  '/api/notify/booking-lifecycle': handleBookingLifecycle,
};

// Reads at most `limit` bytes, so a large body never sits in memory; null means it was too large
async function readBodyWithLimit(
  req: Request,
  limit: number,
): Promise<string | null> {
  const declared = Number(req.headers.get('Content-Length') ?? '0');
  if (declared > limit) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function handleApiRequest(
  req: Request,
  env: Env,
): Promise<Response> {
  const path = new URL(req.url).pathname;
  const handler = ROUTES[path];
  if (!handler) {
    return jsonResponse({ error: 'Not found' }, 404);
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, {
      Allow: 'POST',
    });
  }
  const contentType = req.headers.get('Content-Type') ?? '';
  if (!/^application\/json\b/i.test(contentType)) {
    return jsonResponse(
      { error: 'Content-Type must be application/json' },
      415,
    );
  }
  const body = await readBodyWithLimit(req, MAX_BODY_BYTES);
  if (body === null) {
    return jsonResponse({ error: 'Request body is too large' }, 413);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    log('error', 'api not configured', { path });
    return jsonResponse({ error: 'Function is not configured' }, 500);
  }

  const token = readBearerToken(req);
  const userId = token
    ? await verifyAccessToken(token, env.SUPABASE_URL)
    : null;
  if (!token || !userId) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }

  if (env.NOTIFY_RATE_LIMITER) {
    const { success } = await env.NOTIFY_RATE_LIMITER.limit({ key: userId });
    if (!success) {
      log('warn', 'rate limited', { path, userId });
      return jsonResponse({ error: 'Too many requests' }, 429, {
        'Retry-After': '60',
      });
    }
  }

  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const clientOptions = {
    auth: { persistSession: false, autoRefreshToken: false },
  };
  return handler(
    new Request(req.url, { method: 'POST', headers: req.headers, body }),
    {
      env,
      userId,
      userClient: createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        ...clientOptions,
        global: { headers: { Authorization: `Bearer ${token}` } },
      }),
      createServiceClient: serviceKey
        ? () => createClient(env.SUPABASE_URL, serviceKey, clientOptions)
        : null,
      fetch: (input, init) => fetch(input, init),
    },
  );
}
