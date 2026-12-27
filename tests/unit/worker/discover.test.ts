import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LANGUAGE_TIMEOUT_MS,
  LISTINGS_MAX_STALE_MS,
  LISTINGS_TIMEOUT_MS,
  handleDiscoverRequest,
  resetDiscoverCache,
  serializeForScript,
} from '../../../worker/discover';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import { INJECTED_LISTINGS_ELEMENT_ID } from '../../../shared/services/listingCardQuery';
import { FakeHTMLRewriter } from './htmlRewriter';

const PAGE =
  '<!doctype html><html><head><meta charset="UTF-8" /><title>Goooodstuff</title><script data-early-listings>window.__earlyListings=1</script></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>';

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

// No first cards, only the brand card in place of the title
function expectPlain(html: string) {
  expect(html).toContain('<div id="root"></div>');
  expect(html).not.toContain(INJECTED_LISTINGS_ELEMENT_ID);
  expect(html).toContain('property="og:image"');
  // The app reads the rows itself, and the script starts that read before the JS runs
  expect(html.match(/<script data-early-listings>/g)).toHaveLength(1);
}

const textOf = async (res: Promise<Response>) => (await res).text();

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
      await vi.advanceTimersByTimeAsync(LANGUAGE_TIMEOUT_MS);
      const html = await (await pending).text();
      expect(html).toContain('href="/listings/a"');
      expect(html).not.toContain('lang="th"');
    });
  });

  it('puts the first cards and the rows into the page and drops the early script', async () => {
    const fetcher = vi.fn(async () => jsonResponse([row('a'), row('b')]));
    const res = await handleDiscoverRequest(request(), env(), ctx, fetcher);
    const html = await res.text();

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
      expectPlain(await res.text());
    }
    resetDiscoverCache();
    const res = await handleDiscoverRequest(request(), env(), ctx, async () => {
      throw new Error('network down');
    });
    expectPlain(await res.text());
  });

  it('serves the plain page when every row is hidden from the public', async () => {
    const hidden = { ...row('a'), status: 'draft' };
    const res = await handleDiscoverRequest(request(), env(), ctx, async () =>
      jsonResponse([hidden]),
    );
    expectPlain(await res.text());
  });

  it('serves the plain page after the timeout, then uses the rows the late request fills in', async () => {
    vi.useFakeTimers();
    let release: (res: Response) => void = () => {};
    const fetcher = vi.fn(
      () => new Promise<Response>((resolve) => (release = resolve)),
    );
    const first = textOf(handleDiscoverRequest(request(), env(), ctx, fetcher));
    await vi.advanceTimersByTimeAsync(LISTINGS_TIMEOUT_MS + 1);
    expectPlain(await first);

    release(jsonResponse([row('a')]));
    await vi.advanceTimersByTimeAsync(1);

    const second = await handleDiscoverRequest(request(), env(), ctx, fetcher);
    expect(await second.text()).toContain('href="/listings/a"');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  describe('while the Listings are on their way', () => {
    const decoder = new TextDecoder();
    async function open(language: 'en' | 'th') {
      vi.useFakeTimers();
      clearFeatureFlagCache();
      let release: (res: Response) => void = () => {};
      const res = await handleDiscoverRequest(
        request({ headers: { 'accept-language': language } }),
        { ...env(), FLAG_OVERRIDES: 'thai-language=true' },
        ctx,
        () => new Promise<Response>((resolve) => (release = resolve)),
      );
      const reader = res.body!.getReader();
      const start = decoder.decode((await reader.read()).value);
      const rest = (async () => {
        let text = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return text;
          text += decoder.decode(value);
        }
      })();
      return { start, rest, release: (r: Response) => release(r) };
    }

    it.each([
      ['en', 'Open menu'],
      ['th', 'เปิดเมนู'],
    ] as const)(
      'sends the page start first, then the cards (%s)',
      async (language, label) => {
        const { start, rest, release } = await open(language);
        expect(start.includes('<html lang="th">')).toBe(language === 'th');
        expect(start).toMatch(/<div id="root">$/);
        expect(start).not.toContain('data-early-listings');

        await vi.advanceTimersByTimeAsync(LISTINGS_TIMEOUT_MS - 100);
        release(jsonResponse([row('a')]));
        await vi.advanceTimersByTimeAsync(1);
        const end = await rest;
        expect(end).toContain(`aria-label="${label}"`);
        expect(end).toContain('href="/listings/a"');
        expect(end).toContain(`id="${INJECTED_LISTINGS_ELEMENT_ID}"`);
        expect(end).not.toContain('data-early-listings');
        expect(end).toMatch(/<\/html>$/);
      },
    );

    it.each([
      ['late', null],
      ['empty', () => jsonResponse([])],
      ['an error', () => jsonResponse({ message: 'no' }, 500)],
    ])('ends with the plain page when they are %s', async (_name, answer) => {
      for (const language of ['en', 'th'] as const) {
        resetDiscoverCache();
        const { start, rest, release } = await open(language);
        if (answer) release(answer());
        await vi.advanceTimersByTimeAsync(LISTINGS_TIMEOUT_MS);
        expectPlain(start + (await rest));
      }
    });
  });

  it('finds the empty root in the real index.html', () => {
    expect(readFileSync('index.html', 'utf8')).toContain(
      '<div id="root"></div>',
    );
  });

  it('serves the page as it is when it has no empty root', async () => {
    const e = env();
    const html = '<html><head><title>x</title></head><body></body></html>';
    e.ASSETS.fetch = vi.fn(
      async () =>
        new Response(html, { headers: { 'Content-Type': 'text/html' } }),
    );
    const res = await handleDiscoverRequest(request(), e, ctx, async () =>
      jsonResponse([row('a')]),
    );
    expect(await res.text()).toContain('<body></body></html>');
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
    const pending = textOf(
      handleDiscoverRequest(request(), env(), ctx, fetcher),
    );
    await vi.advanceTimersByTimeAsync(LISTINGS_TIMEOUT_MS + 1);
    expectPlain(await pending);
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
    expectPlain(await res.text());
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
