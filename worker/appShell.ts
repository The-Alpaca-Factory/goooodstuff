import type { Env } from './types';

type AssetsEnv = Pick<Env, 'ASSETS'>;

// Folders in dist/ that hold only files. No client route lives under them.
const FILE_PREFIXES = [
  '/assets/',
  '/fonts/',
  '/icons/',
  '/images/',
  '/screenshots/',
];

export function isFilePath(pathname: string): boolean {
  return FILE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

// The asset binding has no SPA fallback (not_found_handling is "none"), so a client route asks for "/", which is index.html.
export function appShellUrl(req: Request): string {
  return new URL('/', req.url).href;
}

export function fetchAppShell(req: Request, env: AssetsEnv): Promise<Response> {
  return env.ASSETS.fetch(
    new Request(appShellUrl(req), { method: req.method, headers: req.headers }),
  );
}

// During a deploy a browser can ask for a file its data center does not have yet. HTML here would be cached for a year as that file (#613).
export function missingFileResponse(): Response {
  return new Response('Not found', {
    status: 404,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

// The app still loads and shows its own screen; only the status says there is no such page.
export function asNotFound(page: Response): Response {
  if (!page.ok) return page;
  const headers = new Headers(page.headers);
  headers.delete('etag');
  return new Response(page.body, { status: 404, headers });
}
