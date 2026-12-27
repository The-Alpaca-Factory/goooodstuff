import type { Env } from '../types';
import { stubReader } from './stub';

export type ScheduleReader = (
  model: string,
  inputs: object,
  options: { signal: AbortSignal },
) => Promise<unknown>;

const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];

// A deployed Worker always talks to a hosted Supabase, so a wrong var can never put the stub in production
function stubAllowed(env: Env) {
  if (env.ENVIRONMENT === 'production') return false;
  try {
    return LOCAL_HOSTS.includes(new URL(env.SUPABASE_URL).hostname);
  } catch {
    return false;
  }
}

export function scheduleReader(
  env: Env,
  stubCode: string | null,
): ScheduleReader | null {
  // Asking for the stub never reaches the real model, also where the stub is not allowed
  if ((env.SCHEDULE_READER as string) === 'stub') {
    return stubAllowed(env) ? stubReader(stubCode) : null;
  }
  const ai = env.AI;
  if (!ai) return null;
  return ai.run.bind(ai) as unknown as ScheduleReader;
}
