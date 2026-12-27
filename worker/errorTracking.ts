import { scrubDeep } from '../shared/utils/scrubPii';
import { currentRequestId } from './requestId';
import type { Env } from './types';

const CAPTURE_URL = 'https://eu.i.posthog.com/capture/';
const STACK_LINE = /^\s*at (?:(.*?) \()?(.*?):(\d+):(\d+)\)?$/;

function parseFrames(stack: string | undefined) {
  return (stack ?? '')
    .split('\n')
    .map((line) => STACK_LINE.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => ({
      // PostHog rejects a frame without a function name, so anonymous frames get '?' as posthog-js does
      function: m[1] || '?',
      filename: m[2],
      lineno: Number(m[3]),
      colno: Number(m[4]),
      platform: 'javascript',
    }))
    .reverse();
}

// A PostHog `$exception` event. Worker errors carry no personal data, so they do not depend on consent; the scrubber still runs.
export function buildExceptionEvent(
  env: Pick<Env, 'POSTHOG_KEY' | 'ENVIRONMENT' | 'RELEASE'>,
  error: unknown,
  requestId: string | undefined,
) {
  const err = error instanceof Error ? error : new Error(String(error));
  return scrubDeep({
    api_key: env.POSTHOG_KEY,
    event: '$exception',
    distinct_id: 'goooodstuff-worker',
    timestamp: new Date().toISOString(),
    properties: {
      $lib: 'goooodstuff-worker',
      $process_person_profile: false,
      environment: env.ENVIRONMENT,
      release: env.RELEASE,
      request_id: requestId,
      $exception_list: [
        {
          type: err.name,
          value: err.message,
          mechanism: { handled: false, synthetic: false },
          stacktrace: { type: 'raw', frames: parseFrames(err.stack) },
        },
      ],
    },
  });
}

// No POSTHOG_KEY means no-op. Never throws and never delays the response.
export function reportError(
  env: Env,
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  error: unknown,
  doFetch: typeof fetch = fetch,
): void {
  if (!env.POSTHOG_KEY?.trim()) return;
  try {
    const sending = doFetch(CAPTURE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildExceptionEvent(env, error, currentRequestId())),
    }).catch(() => {});
    ctx?.waitUntil(sending);
  } catch {
    // Reporting must never break a request
  }
}
