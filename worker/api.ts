import { createClient } from '@supabase/supabase-js';
import { Hono, type MiddlewareHandler } from 'hono';
import { readBearerToken, verifyAccessToken } from './auth';
import { jsonResponse, MAX_BODY_BYTES } from './http';
import { errorFields, log } from './log';
import { handleBookingLifecycle } from './routes/bookingLifecycle';
import { handleHostVerification } from './routes/hostVerification';
import type { Env, RouteContext } from './types';

type RouteHandler = (req: Request, ctx: RouteContext) => Promise<Response>;

const ROUTES: Record<string, RouteHandler> = {
  '/api/notify/host-verification': handleHostVerification,
  '/api/notify/booking-lifecycle': handleBookingLifecycle,
};

type ApiEnv = {
  Bindings: Env;
  Variables: { body: string; token: string; userId: string };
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

const postJsonOnly: MiddlewareHandler<ApiEnv> = async (c, next) => {
  if (c.req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, {
      Allow: 'POST',
    });
  }
  if (!/^application\/json\b/i.test(c.req.header('Content-Type') ?? '')) {
    return jsonResponse(
      { error: 'Content-Type must be application/json' },
      415,
    );
  }
  const body = await readBodyWithLimit(c.req.raw, MAX_BODY_BYTES);
  if (body === null) {
    return jsonResponse({ error: 'Request body is too large' }, 413);
  }
  c.set('body', body);
  await next();
};

const requireConfig: MiddlewareHandler<ApiEnv> = async (c, next) => {
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_ANON_KEY) {
    log('error', 'api not configured', { path: c.req.path });
    return jsonResponse({ error: 'Function is not configured' }, 500);
  }
  await next();
};

const requireUser: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const token = readBearerToken(c.req.raw);
  const userId = token
    ? await verifyAccessToken(token, c.env.SUPABASE_URL)
    : null;
  if (!token || !userId) {
    return jsonResponse({ error: 'Authentication required' }, 401);
  }
  c.set('token', token);
  c.set('userId', userId);
  await next();
};

const rateLimitPerUser: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const limiter = c.env.NOTIFY_RATE_LIMITER;
  if (limiter) {
    const userId = c.get('userId');
    const { success } = await limiter.limit({ key: userId });
    if (!success) {
      log('warn', 'rate limited', { path: c.req.path, userId });
      return jsonResponse({ error: 'Too many requests' }, 429, {
        'Retry-After': '60',
      });
    }
  }
  await next();
};

function runRoute(handler: RouteHandler): MiddlewareHandler<ApiEnv> {
  return (c) => {
    const { env } = c;
    const token = c.get('token');
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    const clientOptions = {
      auth: { persistSession: false, autoRefreshToken: false },
    };
    return handler(
      new Request(c.req.url, {
        method: 'POST',
        headers: c.req.raw.headers,
        body: c.get('body'),
      }),
      {
        env,
        userId: c.get('userId'),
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
  };
}

export const app = new Hono<ApiEnv>();

for (const [path, handler] of Object.entries(ROUTES)) {
  app.all(
    path,
    postJsonOnly,
    requireConfig,
    requireUser,
    rateLimitPerUser,
    runRoute(handler),
  );
}

app.notFound(() => jsonResponse({ error: 'Not found' }, 404));

app.onError((err, c) => {
  log('error', 'unhandled api error', {
    path: c.req.path,
    ...errorFields(err),
  });
  return jsonResponse({ error: 'Internal error' }, 500);
});

export function handleApiRequest(req: Request, env: Env): Promise<Response> {
  return Promise.resolve(app.fetch(req, env));
}
