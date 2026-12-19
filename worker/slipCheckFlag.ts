import type { Env } from './types';

// Apart from slipCheck.ts so the lifecycle route can read it without a circular import
export function isSlipCheckEnabled(env: Env): boolean {
  return (
    (env.SLIP_CHECK_ENABLED as string) === 'true' &&
    Boolean(env.SLIP_CHECK_QUEUE)
  );
}
