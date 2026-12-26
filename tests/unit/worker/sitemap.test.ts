import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildSitemap,
  handleRobotsTxtRequest,
  handleSitemapRequest,
} from '../../../worker/sitemap';

const env = {
  SUPABASE_URL: 'https://proj.supabase.co/',
  SUPABASE_ANON_KEY: 'anon-key',
};

const pad = (n: number) => String(n).padStart(6, '0');

const listing = (n: number, extra: Record<string, unknown> = {}) => ({
  id: pad(n),
  slug: `listing-${n}`,
  status: 'published',
  price: 100,
  pricing_options: null,
  studio: { verification_status: 'approved' },
  ...extra,
});

const studio = (n: number) => ({ id: pad(n), slug: `studio-${n}` });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

// Answers like PostgREST: ordered by id, after the given id, at most `cap` rows
function api(tables: Record<string, { id: string }[]>, cap = 1000) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input));
    const after = url.searchParams.get('id')?.replace('gt.', '') ?? '';
    const limit = Math.min(cap, Number(url.searchParams.get('limit')));
    const rows = tables[url.pathname.split('/').at(-1)!];
    return json(rows.filter((row) => row.id > after).slice(0, limit));
  });
}

const read = async (fetcher: typeof fetch, init?: RequestInit) => {
  const res = await handleSitemapRequest(
    new Request('https://app.test/sitemap.xml', init),
    env,
    fetcher,
  );
  const body = await res.text();
  return {
    res,
    body,
    locs: [...body.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]),
  };
};

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('the sitemap', () => {
  it('lists Discover, public Listings and public Studio Schedules', async () => {
    const fetcher = api({
      public_listings: [
        listing(1),
        listing(2, { studio: { verification_status: 'pending' } }),
        listing(3, {
          price: 0,
          studio: { verification_status: 'unverified' },
        }),
        listing(4, { status: 'draft' }),
      ],
      studios: [studio(1)],
    });
    const { res, body, locs } = await read(fetcher);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe(
      'application/xml; charset=utf-8',
    );
    expect(body.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(
      true,
    );
    expect(body).toContain(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    );
    expect(locs).toEqual([
      'https://app.test/discover',
      'https://app.test/listings/listing-1',
      'https://app.test/listings/listing-3',
      'https://app.test/studios/studio-1',
    ]);
    for (const [, init] of fetcher.mock.calls) {
      expect(init?.headers).toMatchObject({
        apikey: 'anon-key',
        Authorization: 'Bearer anon-key',
      });
    }
  });

  it.each([1000, 300])(
    'reads every row when the API returns at most %i',
    async (cap) => {
      const many = Array.from({ length: 2001 }, (_, i) => listing(i + 1));
      const fetcher = api({ public_listings: many, studios: [] }, cap);
      const { locs } = await read(fetcher);
      expect(locs).toHaveLength(2002);
      expect(new Set(locs).size).toBe(2002);
      expect(String(fetcher.mock.calls[0][0])).toContain('order=id.asc');
    },
  );

  it.each<[string, typeof fetch]>([
    ['an error status', async () => json({}, 500)],
    ['a body that is no list', async () => json({ message: 'x' })],
    [
      'a network error',
      async () => {
        throw new Error('down');
      },
    ],
    [
      'a failed second page',
      async (input) =>
        String(input).includes('id=gt.') ? json({}, 500) : json([listing(1)]),
    ],
  ])('answers 503 and no list after %s', async (_name, fetcher) => {
    const { res, body } = await read(fetcher);
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(body).not.toContain('<');
  });

  it('answers 503 with no Supabase settings', async () => {
    const res = await handleSitemapRequest(
      new Request('https://app.test/sitemap.xml'),
      { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' },
    );
    expect(res.status).toBe(503);
  });

  it('refuses a write', async () => {
    const fetcher = api({ public_listings: [], studios: [] });
    expect((await read(fetcher, { method: 'POST' })).res.status).toBe(405);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('escapes XML', () => {
    expect(buildSitemap('https://app.test', ['/a?b&<c>'])).toContain(
      '<loc>https://app.test/a?b&amp;&lt;c&gt;</loc>',
    );
  });
});

describe('robots.txt', () => {
  const rules = readFileSync('public/robots.txt', 'utf8');
  const assets = {
    fetch: async () =>
      new Response(rules, {
        headers: { 'Content-Type': 'text/plain', ETag: '"a"' },
      }),
  } as unknown as Fetcher;

  it('keeps the rules and names the sitemap on the request host', async () => {
    const res = await handleRobotsTxtRequest(
      new Request('https://pr-1.example.test/robots.txt'),
      { ASSETS: assets },
    );
    expect(await res.text()).toBe(
      `${rules.trimEnd()}\n\nSitemap: https://pr-1.example.test/sitemap.xml\n`,
    );
    expect(res.headers.get('etag')).toBeNull();
  });
});
