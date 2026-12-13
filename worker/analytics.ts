import { scrubDeep } from '../src/utils/scrubPii';
import type { Env } from './types';

const CAPTURE_URL = 'https://eu.i.posthog.com/capture/';

export type WorkerEvent = 'slip_checked';

// Operational counts with no personal data, like Worker errors, so they do not depend on consent
export function buildWorkerEvent(
  env: Pick<Env, 'POSTHOG_KEY' | 'ENVIRONMENT' | 'RELEASE'>,
  event: WorkerEvent,
  properties: Record<string, string | number | null>,
) {
  return scrubDeep({
    api_key: env.POSTHOG_KEY,
    event,
    distinct_id: 'goooodstuff-worker',
    timestamp: new Date().toISOString(),
    properties: {
      ...properties,
      $lib: 'goooodstuff-worker',
      $process_person_profile: false,
      environment: env.ENVIRONMENT,
      release: env.RELEASE,
    },
  });
}

// No POSTHOG_KEY means no-op. Never throws and never delays the caller.
export function captureWorkerEvent(
  env: Env,
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  event: WorkerEvent,
  properties: Record<string, string | number | null>,
  doFetch: typeof fetch = fetch,
): void {
  if (!env.POSTHOG_KEY?.trim()) return;
  try {
    const sending = doFetch(CAPTURE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildWorkerEvent(env, event, properties)),
    }).catch(() => {});
    ctx?.waitUntil(sending);
  } catch {
    // Analytics must never break a Slip Check
  }
}
