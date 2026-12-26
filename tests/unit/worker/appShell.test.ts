import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../../../worker/index';
import { FakeHTMLRewriter } from './htmlRewriter';

type WorkerEnv = Parameters<typeof worker.fetch>[1];

function setup() {
  // Like the asset binding with not_found_handling "none": only "/" is a page
  const assets = vi.fn(async (req: Request) =>
    new URL(req.url).pathname === '/'
      ? new Response('<div id="root"></div>', {
          headers: { 'content-type': 'text/html' },
        })
      : new Response(null, { status: 404 }),
  );
  const env = {
    ASSETS: { fetch: assets },
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
  } as unknown as WorkerEnv;
  const ctx = {
    waitUntil: vi.fn(),
    passThroughOnException: vi.fn(),
  } as unknown as ExecutionContext;
  const get = (path: string) =>
    worker.fetch(
      new Request(`https://app.test${path}`) as Parameters<
        typeof worker.fetch
      >[0],
      env,
      ctx,
    );
  return { assets, get };
}

describe('paths with no matching static asset (#613)', () => {
  beforeEach(() => vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter));
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    '/assets/index-old.js',
    '/assets/index-old.css',
    '/fonts/gone.woff2',
    '/icons/gone.png',
    '/images/activities/gone.webp',
  ])('%s is a 404 that is never cached', async (path) => {
    const { assets, get } = setup();
    const res = await get(path);
    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-type')).not.toContain('html');
    expect(assets).not.toHaveBeenCalled();
  });

  it.each(['/nope', '/bookings/abc?tab=past', '/host/listings/new'])(
    '%s is a 404 that still loads the app',
    async (path) => {
      const { get } = setup();
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(res.headers.get('x-robots-tag')).toBe('noindex');
      expect(await res.text()).toContain('id="root"');
    },
  );

  it.each([
    '/login',
    '/bookings?tab=past',
    '/host/pottery/edit',
    '/discover',
    '/listings/yoga',
    '/listings/yoga/book',
  ])('%s returns the app', async (path) => {
    const { get } = setup();
    const res = await get(path);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('id="root"');
  });

  it('an unknown API path stays a JSON 404', async () => {
    const { get } = setup();
    const res = await get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('json');
  });
});
