import {
  FEATURE_FLAG_KEYS,
  allFlagsOff,
  isFeatureFlagKey,
  type FeatureFlags,
} from '../shared/lib/featureFlags';
import { captureWorkerEvent } from './analytics';
import type { Env } from './types';

export const FLAGS_URL = 'https://eu.i.posthog.com/flags/?v=2';
export const ANONYMOUS_DISTINCT_ID = 'anonymous';
export const FLAGS_TIMEOUT_MS = 1_500;
export const FLAGS_CACHE_TTL_MS = 60_000;
export const FLAGS_CACHE_MAX_ENTRIES = 500;

type FailureReason =
  | 'timeout'
  | 'network'
  | 'http_error'
  | 'invalid_response'
  | 'errors_while_computing'
  | 'quota_limited';

interface CacheEntry {
  flags: FeatureFlags;
  expiresAt: number;
}

// Per Worker instance: a new instance starts empty, which only costs one extra PostHog call
const cache = new Map<string, CacheEntry>();

export function clearFeatureFlagCache(): void {
  cache.clear();
}

export interface EvaluateFlagsDeps {
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

// "ai-schedule-import=true,other=false"; unknown keys and values other than true/false are ignored
export function parseFlagOverrides(
  raw: string | undefined,
): Partial<FeatureFlags> {
  const overrides: Partial<FeatureFlags> = {};
  for (const pair of (raw ?? '').split(',')) {
    const [key, value] = pair.split('=').map((part) => part.trim());
    if (!key || !isFeatureFlagKey(key)) continue;
    if (value === 'true') overrides[key] = true;
    if (value === 'false') overrides[key] = false;
  }
  return overrides;
}

function overridesFor(env: Env): Partial<FeatureFlags> {
  // Overrides exist for local runs and E2E; production must answer only to PostHog
  if (env.ENVIRONMENT === 'production') return {};
  return parseFlagOverrides(env.FLAG_OVERRIDES);
}

function readCache(distinctId: string, now: number): FeatureFlags | null {
  const entry = cache.get(distinctId);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    cache.delete(distinctId);
    return null;
  }
  return entry.flags;
}

function writeCache(distinctId: string, flags: FeatureFlags, now: number) {
  cache.delete(distinctId);
  if (cache.size >= FLAGS_CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(distinctId, { flags, expiresAt: now + FLAGS_CACHE_TTL_MS });
}

type RemoteResult =
  | { ok: true; flags: FeatureFlags }
  | { ok: false; reason: FailureReason };

function readFlagsResponse(body: unknown): RemoteResult {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, reason: 'invalid_response' };
  }
  const record = body as Record<string, unknown>;
  if (
    Array.isArray(record.quotaLimited) &&
    record.quotaLimited.includes('feature_flags')
  ) {
    return { ok: false, reason: 'quota_limited' };
  }
  if (record.errorsWhileComputingFlags === true) {
    return { ok: false, reason: 'errors_while_computing' };
  }
  const remote = record.flags;
  if (typeof remote !== 'object' || remote === null) {
    return { ok: false, reason: 'invalid_response' };
  }
  const flags = allFlagsOff();
  for (const key of FEATURE_FLAG_KEYS) {
    const entry = (remote as Record<string, unknown>)[key];
    flags[key] =
      typeof entry === 'object' &&
      entry !== null &&
      (entry as { enabled?: unknown }).enabled === true;
  }
  return { ok: true, flags };
}

async function fetchRemoteFlags(
  env: Env,
  key: string,
  distinctId: string,
  doFetch: typeof fetch,
  timeoutMs: number,
): Promise<RemoteResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await doFetch(FLAGS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Only the distinct id and the environment leave the Worker (ADR 0018)
      body: JSON.stringify({
        api_key: key,
        distinct_id: distinctId,
        person_properties: { environment: env.ENVIRONMENT || 'local' },
        flag_keys_to_evaluate: [...FEATURE_FLAG_KEYS],
        geoip_disable: true,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, reason: 'http_error' };
    return readFlagsResponse(await res.json().catch(() => null));
  } catch {
    return {
      ok: false,
      reason: controller.signal.aborted ? 'timeout' : 'network',
    };
  } finally {
    clearTimeout(timer);
  }
}

// Never throws: any failure means every flag is off
export async function evaluateFlags(
  env: Env,
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  distinctId: string,
  deps: EvaluateFlagsDeps = {},
): Promise<FeatureFlags> {
  const overrides = overridesFor(env);
  const key = env.POSTHOG_KEY?.trim();
  if (!key) return { ...allFlagsOff(), ...overrides };

  const now = (deps.now ?? Date.now)();
  const cached = readCache(distinctId, now);
  if (cached) return { ...cached, ...overrides };

  const result = await fetchRemoteFlags(
    env,
    key,
    distinctId,
    deps.fetch ?? fetch,
    deps.timeoutMs ?? FLAGS_TIMEOUT_MS,
  );
  // A failure is cached too, so an outage costs one slow call per user per minute, not one per request
  const flags = result.ok ? result.flags : allFlagsOff();
  if (!result.ok) {
    captureWorkerEvent(
      env,
      ctx,
      'feature_flags_failed',
      { reason: result.reason },
      deps.fetch,
    );
  }
  writeCache(distinctId, flags, now);
  return { ...flags, ...overrides };
}
