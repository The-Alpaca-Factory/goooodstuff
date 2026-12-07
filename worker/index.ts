import { createClient } from '@supabase/supabase-js';
import { readBearerToken, verifyAccessToken } from './auth';
import { jsonResponse } from './http';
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

export async function handleApiRequest(
  req: Request,
  env: Env,
): Promise<Response> {
  const handler = ROUTES[new URL(req.url).pathname];
  if (!handler) {
    return jsonResponse({ error: 'Not found' }, 404);
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return jsonResponse({ error: 'Function is not configured' }, 500);
  }

  const token = readBearerToken(req);
  const userId = token
    ? await verifyAccessToken(token, env.SUPABASE_URL)
    : null;
  if (!token || !userId) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }

  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const clientOptions = {
    auth: { persistSession: false, autoRefreshToken: false },
  };
  return handler(req, {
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
  });
}

export default {
  fetch: handleApiRequest,
};
