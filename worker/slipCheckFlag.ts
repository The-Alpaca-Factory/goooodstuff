import { evaluateFlags } from './featureFlags';
import type { Env } from './types';

// Apart from slipCheck.ts so the lifecycle route can read it without a circular import
export async function isSlipCheckEnabled(
  env: Env,
  ctx: Pick<ExecutionContext, 'waitUntil'> | undefined,
  guestId: string,
): Promise<boolean> {
  if (!env.SLIP_CHECK_QUEUE) return false;
  // Same distinct id as the Guest's /api/flags call, so the browser and the Worker agree
  const flags = await evaluateFlags(env, ctx, guestId);
  return flags['slip-check'];
}
