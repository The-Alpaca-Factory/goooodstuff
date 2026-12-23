import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LISTINGS_MAX_STALE_MS,
  LISTINGS_TIMEOUT_MS,
  handleDiscoverRequest,
  resetDiscoverCache,
  serializeForScript,
} from '../../../worker/discover';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import { INJECTED_LISTINGS_ELEMENT_ID } from '../../../src/services/listingCardQuery';

const PAGE =
  '<!doctype html><html><head><meta charset="UTF-8" /><script data-early-listings>window.__earlyListings=1</script></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>';

// Node has no HTMLRewriter; this stand-in covers the two selectors the Worker uses.
class FakeHTMLRewriter {
  private handlers: Array<[string, { element(el: unknown): void }]> = [];
  on(selector: string, handler: { element(el: unknown): void }) {
    this.handlers.push([selector, handler]);
    return this;
  }
  transform(res: Response): Response {
    const handlers = this.handlers;
    const body = res.text().then((text) => {
      let out = text;
      for (const [selector, handler] of handlers) {
        if (selector === 'script[data-early-listings]') {
          handler.element({
            remove: () => {
              out = out.replace(
                /<script data-early-listings>.*?<\/script>/,
                '',
              );
            },
          });
        } else if (selector === 'html') {
          handler.element({
            setAttribute: (name: string, value: string) => {
              out = out.replace('<html>', `<html ${name}="${value}">`);
            },
          });
        } else {
          handler.element({
            setInnerContent: (html: string) => {
              out = out.replace(
                '<div id="root"></div>',
                `<div id="root">${html}</div>`,
              );
            },
            after: (html: string) => {
              out = out.replace(
                '</div><script type="module"',
                `</div>${html}<script type="module"`,
              );
            },
          });
        }
      }
      return out;
    });
    return new Response(
      new ReadableStream({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode(await body));
          controller.close();
        },
      }),
      res,
    );
  }
}

function row(slug: string, title = `Title ${slug}`) {
  return {
    id: `id-${slug}`,
    studio_id: 's1',
    slug,
    title,
    tagline: 't',
    category: 'Craft',
    custom_category_label: null,
    neighborhood: 'Ari',
    meeting_point: 'm',
    price: 900,
    youth_allowed: false,
    youth_price: null,
    duration_hours: 2,
    max_group_size: 8,
    images: [{ url: '/images/activities/pottery-1.webp', alt: 'Pot' }],
    status: 'published',
    rating_avg: 4.5,
    review_count: 3,
    created_at: '2026-01-01T00:00:00Z',
    studio: { id: 's1', name: 'S', verification_status: 'approved' },
    sessions: [
      {
        id: `s-${slug}`,
        listing_id: `id-${slug}`,
        starts_at: '2099-12-20T07:00:00Z',
        ends_at: '2099-12-20T09:00:00Z',
        capacity: 8,
        booked_seats: 1,
        status: 'open',
      },
    ],
  };
}

const env = () => ({
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  ASSETS: {
    fetch: vi.fn(
      async () =>
        new Response(PAGE, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=0, must-revalidate',
            ETag: '"abc"',
          },
        }),
    ),
  } as unknown as Fetcher,
});

const ctx = { waitUntil: vi.fn() };
const request = (init?: RequestInit) =>
  new Request('https://example.test/discover', init);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('handleDiscoverRequest', () => {
  beforeEach(() => {
    resetDiscoverCache();
    vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe('language (#660)', () => {
    const thaiRequest = (headers: Record<string, string> = {}) =>
      request({ headers: { 'accept-language': 'th-TH,th;q=0.9', ...headers } });
    const rows = async () => jsonResponse([row('a')]);
    const flagOn = () => ({
      ...env(),
      FLAG_OVERRIDES: 'thai-language=true',
    });
    const page = async (req: Request, e = flagOn(), fetcher = rows) =>
      (await handleDiscoverRequest(req, e, ctx, fetcher)).text();

    beforeEach(() => clearFeatureFlagCache());

    it('serves Thai to a Thai reader while the flag is on', async () => {
      const html = await page(thaiRequest());
      expect(html).toContain('<html lang="th">');
      expect(html).toContain('aria-label="เปิดเมนู"');
    });

    it('says that the page depends on the cookie and Accept-Language', async () => {
      for (const e of [env(), flagOn()]) {
        resetDiscoverCache();
        const res = await handleDiscoverRequest(thaiRequest(), e, ctx, rows);
        expect(res.headers.get('vary')).toBe('Cookie, Accept-Language');
        expect(res.headers.get('set-cookie')).toBeNull();
      }
    });

    it('takes the cookie before Accept-Language', async () => {
      const html = await page(thaiRequest({ cookie: 'goooodstuff_lang=en' }));
      expect(html).not.toContain('lang="th"');
      expect(html).toContain('aria-label="Open menu"');
    });

    it('stays English with the flag off', async () => {
      const html = await page(thaiRequest(), env());
      expect(html).not.toContain('lang="th"');
      expect(html).toContain('aria-label="Open menu"');
    });

    it('marks a page without cards as Thai too', async () => {
      const html = await page(thaiRequest(), flagOn(), async () =>
        jsonResponse([]),
      );
      expect(html).toContain('<html lang="th">');
    });

    it('stays English, with the cards, when the flag answer is slow', async () => {
      vi.useFakeTimers();
      const e = { ...env(), POSTHOG_KEY: 'phc_test' };
      const fetcher = vi.fn((url: string | URL | Request) =>
        String(url).includes('posthog')
          ? new Promise<Response>(() => {})
          : rows(),
      );
      const pending = handleDiscoverRequest(thaiRequest(), e, ctx, fetcher);
      await vi.advanceTimersByTimeAsync(LISTINGS_TIMEOUT_MS);
      const html = await (await pending).text();
      expect(html).toContain('href="/listings/a"');
      expect(html).not.toContain('lang="th"');
    });
  });

  it('puts the first cards and the rows into the page and drops the early script', async () => {
    const fetcher = vi.fn(async () => jsonResponse([row('a'), row('b')]));
    const res = await handleDiscoverRequest(request(), env(), ctx, fetcher);
    const html = await res.text();

    expect(res.headers.get('x-first-screen')).toBe('worker');
    expect(res.headers.get('etag')).toBeNull();
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=0, must-revalidate',
    );
    expect(html).toContain('href="/listings/a"');
    expect(html).toContain(`id="${INJECTED_LISTINGS_ELEMENT_ID}"`);
    expect(html).not.toContain('data-early-listings');

    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain('https://proj.supabase.co/rest/v1/public_listings?');
    expect(url).toContain('status=eq.published');
    expect(init.headers).toMatchObject({ apikey: 'anon-key' });
  });

  it('serves the plain page when Supabase fails, is empty or sends bad data', async () => {
    for (const make of [
      () => jsonResponse({ message: 'no' }, 500),
      () => jsonResponse([]),
      () => jsonResponse({ not: 'an array' }),
    ]) {
      resetDiscoverCache();
      const res = await handleDiscoverRequest(request(), env(), ctx, async () =>
        make(),
      );
      expect(await res.text()).toBe(PAGE);
      expect(res.headers.get('x-first-screen')).toBeNull();
    }
    resetDiscoverCache();
    const res = await handleDiscoverRequest(request(), env(), ctx, async () => {
      throw new Error('network down');
    });
    expect(await res.text()).toBe(PAGE);
  });

  it('serves the plain page when every row is hidden from the public', async () => {
    const hidden = { ...row('a'), status: 'draft' };
    const res = await handleDiscoverRequest(request(), env(), ctx, async () =>
      jsonResponse([hidden]),
    );
    expect(await res.text()).toBe(PAGE);
  });

  it('serves the plain page after the timeout, then uses the rows the late request fills in', async () => {
    vi.useFakeTimers();
    let release: (res: Response) => void = () => {};
    const fetcher = vi.fn(
      () => new Promise<Response>((resolve) => (release = resolve)),
    );
    const first = handleDiscoverRequest(request(), env(), ctx, fetcher);
    await vi.advanceTimersByTimeAsync(LISTINGS_TIMEOUT_MS + 1);
    expect(await (await first).text()).toBe(PAGE);

    release(jsonResponse([row('a')]));
    await vi.advanceTimersByTimeAsync(1);

    const second = await handleDiscoverRequest(request(), env(), ctx, fetcher);
    expect(await second.text()).toContain('href="/listings/a"');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('caches the rows for a minute', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(async () => jsonResponse([row('a')]));
    await (await handleDiscoverRequest(request(), env(), ctx, fetcher)).text();
    await (await handleDiscoverRequest(request(), env(), ctx, fetcher)).text();
    expect(fetcher).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(61_000);
    await (await handleDiscoverRequest(request(), env(), ctx, fetcher)).text();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  describe('DISCOVER_TTL_MS', () => {
    const load = async (ttl: string | undefined, afterMs: number) => {
      vi.useFakeTimers({ now: new Date('2026-12-20T00:00:00Z') });
      const put = vi.fn(async (_req: Request, _res: Response) => {});
      vi.stubGlobal('caches', {
        default: { match: vi.fn(async () => undefined), put },
      });
      const fetcher = vi.fn(async () => jsonResponse([row('a')]));
      const testEnv = { ...env(), DISCOVER_TTL_MS: ttl };
      await handleDiscoverRequest(request(), testEnv, ctx, fetcher);
      await vi.advanceTimersByTimeAsync(afterMs);
      await handleDiscoverRequest(request(), testEnv, ctx, fetcher);
      return {
        fetches: fetcher.mock.calls.length,
        cacheControl: put.mock.calls[0][1].headers.get('cache-control'),
      };
    };

    it.each([undefined, '', 'soon', '0', '-5', 'Infinity'])(
      'keeps the rows for 60 seconds when it is %j',
      async (ttl) => {
        expect(await load(ttl, 59_999)).toEqual({
          fetches: 1,
          cacheControl: 'public, max-age=60',
        });
        resetDiscoverCache();
        expect((await load(ttl, 60_000)).fetches).toBe(2);
      },
    );

    it('sets both the memory and the edge cache time when it is valid', async () => {
      expect(await load('2000', 1_999)).toEqual({
        fetches: 1,
        cacheControl: 'public, max-age=2',
      });
      resetDiscoverCache();
      expect((await load('2000', 2_000)).fetches).toBe(2);
    });
  });

  it('does not ask the assets for a 304 of the plain page', async () => {
    const e = env();
    await handleDiscoverRequest(
      request({ headers: { 'If-None-Match': '"abc"', Range: 'bytes=0-9' } }),
      e,
      ctx,
      async () => jsonResponse([row('a')]),
    );
    const sent = (e.ASSETS.fetch as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as Request;
    expect(sent.headers.get('if-none-match')).toBeNull();
    expect(sent.headers.get('range')).toBeNull();
  });

  it('passes non-GET requests and missing config through to the assets', async () => {
    const e = env();
    const fetcher = vi.fn();
    await handleDiscoverRequest(request({ method: 'HEAD' }), e, ctx, fetcher);
    await handleDiscoverRequest(
      request(),
      { ...e, SUPABASE_URL: '' },
      ctx,
      fetcher,
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(e.ASSETS.fetch).toHaveBeenCalledTimes(2);
  });

  it('returns a non-HTML asset response unchanged', async () => {
    const e = env();
    e.ASSETS.fetch = vi.fn(async () => new Response('nope', { status: 404 }));
    const res = await handleDiscoverRequest(request(), e, ctx, async () =>
      jsonResponse([row('a')]),
    );
    expect(res.status).toBe(404);
  });
});

describe('stale rows', () => {
  beforeEach(() => {
    resetDiscoverCache();
    vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('serves stale rows at once and refreshes in the background', async () => {
    const waitUntil = vi.fn();
    const fetcher = vi
      .fn()
      .mockImplementationOnce(async () => jsonResponse([row('old')]))
      .mockImplementation(async () => jsonResponse([row('new')]));
    await (
      await handleDiscoverRequest(request(), env(), { waitUntil }, fetcher)
    ).text();
    await vi.advanceTimersByTimeAsync(120_000);

    const stale = await handleDiscoverRequest(
      request(),
      env(),
      { waitUntil },
      fetcher,
    );
    expect(await stale.text()).toContain('href="/listings/old"');
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(2);

    const next = await handleDiscoverRequest(
      request(),
      env(),
      { waitUntil },
      fetcher,
    );
    expect(await next.text()).toContain('href="/listings/new"');
  });

  it('blocks again once the rows are older than the stale window', async () => {
    const fetcher = vi.fn(async () => jsonResponse([row('a')]));
    await (await handleDiscoverRequest(request(), env(), ctx, fetcher)).text();
    await vi.advanceTimersByTimeAsync(61_000 + LISTINGS_MAX_STALE_MS);
    let release: (res: Response) => void = () => {};
    fetcher.mockImplementationOnce(
      () => new Promise<Response>((r) => (release = r)),
    );
    const pending = handleDiscoverRequest(request(), env(), ctx, fetcher);
    await vi.advanceTimersByTimeAsync(LISTINGS_TIMEOUT_MS + 1);
    expect(await (await pending).text()).toBe(PAGE);
    release(jsonResponse([row('a')]));
  });

  it('falls back to the plain asset when loading throws', async () => {
    const e = env();
    let calls = 0;
    e.ASSETS.fetch = vi.fn(async () => {
      if (calls++ === 0) throw new Error('boom');
      return new Response(PAGE, { headers: { 'Content-Type': 'text/html' } });
    });
    const res = await handleDiscoverRequest(request(), e, ctx, async () =>
      jsonResponse([row('a')]),
    );
    expect(await res.text()).toBe(PAGE);
  });
});

describe('serializeForScript', () => {
  it('cannot end the script block or open a comment', () => {
    const out = serializeForScript([{ title: '</script><!-- &  ' }]);
    expect(out).not.toContain('<');
    expect(out).not.toContain('>');
    expect(out).not.toContain(' ');
    expect(JSON.parse(out)[0].title).toBe('</script><!-- &  ');
  });
});
