import { createClient } from '@supabase/supabase-js';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { every } from 'hono/combine';
import { HTTPException } from 'hono/http-exception';
import { validator } from 'hono/validator';
import {
  readLanguageCookie,
  serializeLanguageCookie,
} from '../shared/i18n/language';
import { readBearerToken, verifyAccessToken } from './auth';
import { apiError, jsonResponse, MAX_BODY_BYTES } from './http';
import { reportError } from './errorTracking';
import { ANONYMOUS_DISTINCT_ID, evaluateFlags } from './featureFlags';
import { handleHealthRequest } from './health';
import { errorFields, log } from './log';
import { handleDeleteEmptyUser } from './routes/account';
import {
  MAX_SCHEDULE_BODY_BYTES,
  handleScheduleImport,
  parseScheduleImportPayload,
} from './routes/scheduleImport';
import {
  handleBookingLifecycle,
  parseBookingLifecyclePayload,
} from './routes/bookingLifecycle';
import {
  handleHostVerification,
  parseHostVerificationPayload,
} from './routes/hostVerification';
import {
  handleResolveListingVideo,
  parseResolveListingVideoPayload,
} from './routes/listingVideo';
import {
  handlePushStatus,
  handleSubscribePush,
  handleUnsubscribePush,
  parseSubscribePayload,
  parseUnsubscribePayload,
} from './routes/push';
import { defaultFeedbackDeps, handleFeedback } from './routes/feedback';
import { handleVerifySlip, readStubCode } from './routes/verifySlip';
import type { Env, RouteContext } from './types';

type ApiEnv = {
  Bindings: Env;
  Variables: { token: string; userId: string; clientSignal: AbortSignal };
};

// Reads at most `limit` bytes, so a large body never sits in memory; null means it was too large
async function readBodyWithLimit(
  req: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(req.headers.get('Content-Length') ?? '0');
  if (declared > limit) return null;
  if (!req.body) return new Uint8Array();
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
  return bytes;
}

const methodNotAllowed = () =>
  apiError('Method not allowed', 405, { Allow: 'POST' });

// Hono's json validator only parses application/json, so anything else stops here with 415
const jsonBodyUpTo =
  (limit: number): MiddlewareHandler<ApiEnv> =>
  async (c, next) => {
    const mediaType = (c.req.header('Content-Type') ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (mediaType !== 'application/json') {
      return apiError('Content-Type must be application/json', 415);
    }
    const body = await readBodyWithLimit(c.req.raw, limit);
    if (body === null) {
      return apiError('Request body is too large', 413);
    }
    c.req.raw = new Request(c.req.raw, { method: 'POST', body });
    await next();
  };

const jsonBodyWithinLimit = jsonBodyUpTo(MAX_BODY_BYTES);

const requireConfig: MiddlewareHandler<ApiEnv> = async (c, next) => {
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_ANON_KEY) {
    log('error', 'api not configured', { path: c.req.path });
    return apiError('Function is not configured', 500);
  }
  await next();
};

const requireUser: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const token = readBearerToken(c.req.raw);
  const userId = token
    ? await verifyAccessToken(token, c.env.SUPABASE_URL)
    : null;
  if (!token || !userId) {
    return apiError('Authentication required', 401);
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
      return apiError('Too many requests', 429, {
        'Retry-After': '60',
      });
    }
  }
  await next();
};

const guard = every(
  jsonBodyWithinLimit,
  requireConfig,
  requireUser,
  rateLimitPerUser,
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Postgres rejects a malformed uuid with an error, which would read as a server fault (#710)
async function ifBookingId<T>(id: string, handle: () => Promise<T>) {
  return UUID.test(id) ? handle() : apiError('Booking not found', 404);
}

// Runs before validator('json'), which would otherwise throw its own 400 for malformed JSON
function requireParsableJson(message: string): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    try {
      await c.req.json();
    } catch {
      return apiError(message, 400);
    }
    await next();
  };
}

function jsonPayload<T extends object>(parse: (value: unknown) => T | string) {
  return validator('json', (value) => {
    const parsed = parse(value);
    return typeof parsed === 'string' ? apiError(parsed, 400) : parsed;
  });
}

function routeContext(c: Context<ApiEnv>): RouteContext {
  const { env } = c;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const clientOptions = {
    auth: { persistSession: false, autoRefreshToken: false },
  };
  return {
    env,
    userId: c.get('userId'),
    userClient: createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      ...clientOptions,
      global: { headers: { Authorization: `Bearer ${c.get('token')}` } },
    }),
    createServiceClient: serviceKey
      ? () => createClient(env.SUPABASE_URL, serviceKey, clientOptions)
      : null,
    fetch: (input, init) => fetch(input, init),
    waitUntil: (promise) => {
      try {
        c.executionCtx.waitUntil(promise);
      } catch {
        // No execution context outside the Workers runtime: the work still runs, unawaited
        void promise;
      }
    },
  };
}

function executionContextOf(c: Context<ApiEnv>) {
  try {
    return c.executionCtx;
  } catch {
    // No execution context outside the Workers runtime
    return undefined;
  }
}

// A missing, invalid or expired token is a logged-out visitor: flags must never break a page
async function flagsDistinctId(c: Context<ApiEnv>): Promise<string> {
  const token = readBearerToken(c.req.raw);
  if (!token || !c.env.SUPABASE_URL) return ANONYMOUS_DISTINCT_ID;
  return (
    (await verifyAccessToken(token, c.env.SUPABASE_URL)) ??
    ANONYMOUS_DISTINCT_ID
  );
}

// Off for this caller, or PostHog unreachable: the route does not exist. Nothing else runs first (#589).
const requireScheduleImport: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const flags = await evaluateFlags(
    c.env,
    executionContextOf(c),
    await flagsDistinctId(c),
  );
  if (!flags['ai-schedule-import']) return apiError('Not found', 404);
  // Taken before the body middleware replaces the request
  c.set('clientSignal', c.req.raw.signal);
  await next();
};

export const app = new Hono<ApiEnv>()
  // Public: the flags this visitor sees, evaluated here so the browser never needs PostHog or consent (ADR 0018)
  .get('/api/flags', async (c) =>
    jsonResponse(
      await evaluateFlags(
        c.env,
        executionContextOf(c),
        await flagsDistinctId(c),
      ),
      200,
      { 'Cache-Control': 'private, no-store' },
    ),
  )
  // Public: WebKit keeps a cookie written by JavaScript for 7 days, so an explicit language choice is sent
  // back as Set-Cookie (ADR 0020). It only renews a valid value and never picks one.
  .post('/api/language', (c) => {
    const headers = new Headers({ 'Cache-Control': 'private, no-store' });
    const language = readLanguageCookie(c.req.header('Cookie') ?? '');
    if (language) {
      const secure = new URL(c.req.url).protocol === 'https:';
      headers.set('Set-Cookie', serializeLanguageCookie(language, secure));
    }
    return new Response(null, { status: 204, headers });
  })
  // Public: the browser asks whether push is on and gets this environment's public key
  .get('/api/push/status', (c) => handlePushStatus(c.env))
  .post(
    '/api/push/subscribe',
    guard,
    requireParsableJson('Invalid JSON body'),
    jsonPayload(parseSubscribePayload),
    (c) => handleSubscribePush(c.req.valid('json'), routeContext(c)),
  )
  .post(
    '/api/push/unsubscribe',
    guard,
    requireParsableJson('Invalid JSON body'),
    jsonPayload(parseUnsubscribePayload),
    (c) => handleUnsubscribePush(c.req.valid('json'), routeContext(c)),
  )
  .post(
    '/api/notify/host-verification',
    guard,
    requireParsableJson('Invalid JSON request body'),
    jsonPayload(parseHostVerificationPayload),
    (c) => handleHostVerification(c.req.valid('json'), routeContext(c)),
  )
  .post(
    '/api/notify/booking-lifecycle',
    guard,
    requireParsableJson('Invalid JSON body'),
    jsonPayload(parseBookingLifecyclePayload),
    (c) =>
      ifBookingId(c.req.valid('json').bookingId, () =>
        handleBookingLifecycle(c.req.valid('json'), routeContext(c)),
      ),
  )
  .post(
    '/api/listing-video/resolve',
    guard,
    requireParsableJson('Invalid JSON body'),
    jsonPayload(parseResolveListingVideoPayload),
    (c) => handleResolveListingVideo(c.req.valid('json'), routeContext(c)),
  )
  // Its own chain: the flag comes first, and the large body is read only for a signed-in caller
  .post(
    '/api/schedule-import',
    requireScheduleImport,
    every(requireConfig, requireUser, rateLimitPerUser),
    jsonBodyUpTo(MAX_SCHEDULE_BODY_BYTES),
    // No requireParsableJson: it would parse a large body twice. onError answers malformed JSON.
    jsonPayload(parseScheduleImportPayload),
    (c) =>
      handleScheduleImport(c.req.valid('json'), routeContext(c), {
        signal: c.get('clientSignal'),
        stubCode: c.req.header('X-Stub-Schedule') ?? null,
      }),
  )
  .post('/api/account/delete-empty', guard, (c) =>
    handleDeleteEmptyUser(routeContext(c)),
  )
  // Public: bots are stopped by the honeypot, the minimum open time, Turnstile and the rate limits
  .post('/api/feedback', jsonBodyWithinLimit, (c) => {
    const waitUntil = (promise: Promise<unknown>) => {
      try {
        c.executionCtx.waitUntil(promise);
      } catch {
        void promise;
      }
    };
    return handleFeedback(
      c.req.raw,
      c.env,
      defaultFeedbackDeps(c.env, waitUntil),
    );
  })
  .post(
    '/api/bookings/:id/verify-slip',
    guard,
    requireParsableJson('Invalid JSON body'),
    (c) =>
      ifBookingId(c.req.param('id'), () =>
        handleVerifySlip(
          c.req.param('id'),
          readStubCode(c.req.raw),
          routeContext(c),
        ),
      ),
  );

export type AppType = typeof app;

app.get('/api/health', (c) => handleHealthRequest(c.env));

// Registered after the typed routes and kept out of AppType, so the client sees only the real methods
app.all('/api/flags', () =>
  apiError('Method not allowed', 405, { Allow: 'GET' }),
);
app.all('/api/push/status', () =>
  apiError('Method not allowed', 405, { Allow: 'GET' }),
);
app.all('/api/feedback', methodNotAllowed);
app.all('/api/schedule-import', methodNotAllowed);
app.all('/api/account/delete-empty', methodNotAllowed);
app.all('/api/language', methodNotAllowed);
app.all('/api/push/subscribe', methodNotAllowed);
app.all('/api/push/unsubscribe', methodNotAllowed);
app.all('/api/notify/host-verification', methodNotAllowed);
app.all('/api/notify/booking-lifecycle', methodNotAllowed);
app.all('/api/bookings/:id/verify-slip', methodNotAllowed);
app.all('/api/listing-video/resolve', methodNotAllowed);

app.notFound(() => apiError('Not found', 404));

app.onError((err, c) => {
  // Only Hono's validator throws this, for JSON it cannot parse; its message is never logged
  if (err instanceof HTTPException)
    return apiError('invalid_input', err.status);
  log('error', 'unhandled api error', {
    path: c.req.path,
    ...errorFields(err),
  });
  reportError(c.env, executionContextOf(c), err);
  return apiError('Internal error', 500);
});

export function handleApiRequest(req: Request, env: Env): Promise<Response> {
  return Promise.resolve(app.fetch(req, env));
}
