import { createClient } from '@supabase/supabase-js';
import { captureSurveyResponse } from '../analytics';
import { readBearerToken, verifyAccessToken } from '../auth';
import { jsonResponse, noContentResponse } from '../http';
import type { Env } from '../types';
import { sanitizeUrl } from '../../src/utils/analyticsSanitize';
import {
  FEEDBACK_MIN_OPEN_MS,
  validateFeedbackMessage,
} from '../../src/utils/feedbackMessage';

// ADR 0010: one PostHog project for every environment, so one survey
export const FEEDBACK_SURVEY_ID = '01a292df-073f-0000-6102-17df1d65a8f5';
export const FEEDBACK_QUESTION_ID = 'b3062730-1088-4f5c-a33e-0b5e16d54c59';

export const SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const MAX_PATH_LENGTH = 200;
const MAX_TOKEN_LENGTH = 2048;
// A clock a little ahead of the server still counts as "opened"; a far-future value does not
const CLOCK_SKEW_MS = 60_000;

export interface FeedbackDeps {
  fetch: typeof fetch;
  waitUntil: (promise: Promise<unknown>) => void;
  now: () => number;
  randomId: () => string;
  verifyToken: (token: string) => Promise<string | null>;
  lookupRole: (token: string, userId: string) => Promise<'guest' | 'host'>;
}

export function defaultFeedbackDeps(
  env: Env,
  waitUntil: FeedbackDeps['waitUntil'],
): FeedbackDeps {
  return {
    fetch: (input, init) => fetch(input, init),
    waitUntil,
    now: () => Date.now(),
    randomId: () => crypto.randomUUID(),
    verifyToken: (token) => verifyAccessToken(token, env.SUPABASE_URL),
    lookupRole: async (token, userId) => {
      const client = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      // One Studio per owner, so a Host has exactly one row
      const { data, error } = await client
        .from('studios')
        .select('id')
        .eq('owner_id', userId)
        .maybeSingle();
      return !error && data !== null ? 'host' : 'guest';
    },
  };
}

interface FeedbackPayload {
  message: string;
  honeypot: string;
  openedAt: number;
  turnstileToken: string;
  path: string;
  displayMode: 'browser' | 'standalone';
  analyticsConsent: boolean;
}

function parsePayload(value: unknown): FeedbackPayload | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.message !== 'string') return null;
  if (typeof v.openedAt !== 'number' || !Number.isFinite(v.openedAt)) {
    return null;
  }
  return {
    message: v.message,
    honeypot: typeof v.honeypot === 'string' ? v.honeypot : 'x',
    openedAt: v.openedAt,
    turnstileToken:
      typeof v.turnstileToken === 'string' ? v.turnstileToken : '',
    path: typeof v.path === 'string' ? v.path : '',
    displayMode: v.displayMode === 'standalone' ? 'standalone' : 'browser',
    analyticsConsent: v.analyticsConsent === true,
  };
}

export const invalid = () => jsonResponse({ error: 'invalid' as const }, 400);
const verificationFailed = () =>
  jsonResponse({ error: 'verification_failed' as const }, 403);
export const rateLimited = () =>
  jsonResponse({ error: 'rate_limited' as const }, 429, {
    'Retry-After': '60',
  });

async function passesTurnstile(
  secret: string | undefined,
  token: string,
  doFetch: typeof fetch,
): Promise<boolean> {
  if (!secret?.trim() || !token || token.length > MAX_TOKEN_LENGTH) {
    return false;
  }
  try {
    // No remoteip: the visitor's IP is only ever a rate-limit key
    const res = await doFetch(SITEVERIFY_URL, {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    const result = (await res.json()) as { success?: unknown };
    return result.success === true;
  } catch {
    return false;
  }
}

async function limited(env: Env, key: string): Promise<boolean> {
  const { success } = await env.FEEDBACK_RATE_LIMITER.limit({ key });
  return !success;
}

export function cleanFeedbackPath(path: string): string {
  const clean = sanitizeUrl(path.trim());
  return clean.startsWith('/') ? clean.slice(0, MAX_PATH_LENGTH) : '';
}

export async function handleFeedback(
  req: Request,
  env: Env,
  deps: FeedbackDeps,
): Promise<Response> {
  // Fail closed: without the limiter the bot checks are incomplete
  if (!env.FEEDBACK_RATE_LIMITER) {
    return jsonResponse({ error: 'unavailable' as const }, 503);
  }
  // The IP is only a limiter key: it is never forwarded or stored
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  if (await limited(env, `ip:${ip}`)) return rateLimited();

  let payload: FeedbackPayload | null;
  try {
    payload = parsePayload(await req.json());
  } catch {
    payload = null;
  }
  if (
    !payload ||
    validateFeedbackMessage(payload.message) !== null ||
    payload.honeypot !== '' ||
    deps.now() - payload.openedAt < FEEDBACK_MIN_OPEN_MS ||
    payload.openedAt > deps.now() + CLOCK_SKEW_MS
  ) {
    return invalid();
  }

  const bearer = readBearerToken(req);
  const userId = bearer ? await deps.verifyToken(bearer) : null;
  if (userId && (await limited(env, `user:${userId}`))) return rateLimited();

  if (
    !(await passesTurnstile(
      env.TURNSTILE_SECRET_KEY,
      payload.turnstileToken,
      deps.fetch,
    ))
  ) {
    return verificationFailed();
  }

  const identified = Boolean(userId) && payload.analyticsConsent;
  const role = bearer && userId ? await deps.lookupRole(bearer, userId) : null;
  captureSurveyResponse(
    env,
    { waitUntil: deps.waitUntil },
    {
      surveyId: FEEDBACK_SURVEY_ID,
      questionId: FEEDBACK_QUESTION_ID,
      response: payload.message.trim(),
      path: cleanFeedbackPath(payload.path),
      displayMode: payload.displayMode,
      distinctId: identified && userId ? userId : deps.randomId(),
      identified,
      role,
    },
    deps.fetch,
  );
  return noContentResponse();
}
