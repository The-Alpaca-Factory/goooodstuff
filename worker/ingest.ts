export const INGEST_PREFIX = '/ingest/';

const API_HOST = 'eu.i.posthog.com';
const ASSETS_HOST = 'eu-assets.i.posthog.com';

// Never forwarded: PostHog must not see our cookies, the auth token, the page URL (Referer) or the visitor's IP.
const DROPPED_REQUEST_HEADERS = [
  'cookie',
  'authorization',
  'referer',
  'cf-connecting-ip',
  'x-forwarded-for',
];

export function buildIngestRequest(req: Request): Request {
  const url = new URL(req.url);
  const path = url.pathname.slice(INGEST_PREFIX.length - 1);
  url.hostname = path.startsWith('/static/') ? ASSETS_HOST : API_HOST;
  url.protocol = 'https:';
  url.port = '';
  url.pathname = path;

  const out = new Request(url, req);
  for (const name of DROPPED_REQUEST_HEADERS) out.headers.delete(name);
  return out;
}

export async function handleIngestRequest(req: Request): Promise<Response> {
  try {
    const upstream = await fetch(buildIngestRequest(req));
    const headers = new Headers(upstream.headers);
    headers.delete('set-cookie');
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  } catch {
    // Analytics must never surface as an error to the app
    return new Response(null, { status: 502 });
  }
}
