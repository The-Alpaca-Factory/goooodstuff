import type { Env } from './types';

// The old /activity address opens the date step too
const DATE_STEP_PATH = /^\/(?:listings|activity)\/[^/]+\/book\/?$/i;

// Only the exact production environment is open to search engines, so a missing setting also means noindex.
export function withRobotsRule(
  req: Request,
  env: Pick<Env, 'ENVIRONMENT'>,
  res: Response,
): Response {
  if (!res.headers.get('content-type')?.includes('text/html')) return res;
  const open =
    env.ENVIRONMENT === 'production' &&
    !DATE_STEP_PATH.test(new URL(req.url).pathname);
  if (open) return res;
  const page = new Response(res.body, res);
  page.headers.set('X-Robots-Tag', 'noindex');
  return page;
}
