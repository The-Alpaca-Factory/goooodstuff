import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import {
  buildHeroPreload,
  LISTING_TIMEOUT_MS,
  handleListingRequest,
  matchListingPath,
} from '../../../worker/listing';
import {
  LISTING_HERO_SIZES,
  getActivityImageSrcSet,
} from '../../../src/utils/responsiveImage';
import { FakeHTMLRewriter } from './htmlRewriter';

const PAGE =
  '<!doctype html><html><head><meta charset="UTF-8" /><meta name="description" content="Global" /><title>Goooodstuff</title></head><body><div id="root"></div></body></html>';

function row(slug: string, url = '/images/activities/pottery-1.webp') {
  return {
    id: `id-${slug}`,
    studio_id: 's1',
    slug,
    title: `Title ${slug}`,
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
    images: [{ url, alt: 'Pot' }],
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
        new Response(PAGE, { headers: { 'Content-Type': 'text/html' } }),
    ),
  } as unknown as Fetcher,
});

const ctx = () => {
  const pending: Promise<unknown>[] = [];
  return {
    pending,
    waitUntil: (p: Promise<unknown>) => void pending.push(p),
  };
};
const request = (path: string) => new Request(`https://example.test${path}`);
const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
  });

describe('matchListingPath', () => {
  it('matches the detail page and the date step', () => {
    const detail = { slug: 'pottery', dateStep: false };
    expect(matchListingPath('/listings/pottery')).toEqual(detail);
    expect(matchListingPath('/listings/pottery/')).toEqual(detail);
    expect(matchListingPath('/listings/pottery/book')).toEqual({
      slug: 'pottery',
      dateStep: true,
    });
    expect(matchListingPath('/listings/a%20b')?.slug).toBe('a b');
  });

  it('matches nothing else', () => {
    for (const path of [
      '/listings/pottery/review',
      '/listings/pottery/pay',
      '/listings/',
      '/listings',
      '/discover',
      '/listings/%E0%A4%A',
    ]) {
      expect(matchListingPath(path), path).toBeNull();
    }
  });
});

describe('buildHeroPreload', () => {
  it('uses the same srcset and sizes as the hero image', () => {
    const url = '/images/activities/pottery-1.webp';
    const html = buildHeroPreload(url);
    expect(html).toContain(`imagesrcset="${getActivityImageSrcSet(url)}"`);
    expect(html).toContain(`imagesizes="${LISTING_HERO_SIZES}"`);
    expect(html).toContain('fetchpriority="high"');
  });

  it('preloads only the href for an upload and escapes it', () => {
    const html = buildHeroPreload('https://x.co/a.webp?a=1&b="2"');
    expect(html).not.toContain('imagesrcset');
    expect(html).toContain(
      'href="https://x.co/a.webp?a=1&amp;b=&quot;2&quot;"',
    );
  });
});

const meta = (html: string, key: string) =>
  new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`).exec(
    html,
  )?.[1];

const BRAND = 'Goooodstuff — Go Out. Find Out.';
const BRAND_IMAGE = 'https://example.test/images/preview-default.png';

function photoRow(extra: Record<string, unknown> = {}) {
  return {
    ...row(
      'pottery',
      'https://proj.supabase.co/storage/v1/object/public/listing-covers/a.jpg',
    ),
    title: 'Pottery class',
    tagline: 'Make a cup',
    ...extra,
  };
}

async function open(
  rows: unknown[] | (() => Promise<Response>),
  path = '/listings/pottery',
  { headers = {}, flags = '' } = {},
) {
  const fetcher = vi.fn<typeof fetch>(async () =>
    typeof rows === 'function' ? rows() : json(rows),
  );
  const res = await handleListingRequest(
    new Request(`https://example.test${path}`, { headers }),
    { ...env(), FLAG_OVERRIDES: flags },
    ctx(),
    fetcher,
  );
  return { res, html: await res.text(), fetcher };
}

describe('handleListingRequest', () => {
  beforeEach(() => {
    clearFeatureFlagCache();
    vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('writes the card and the hero on the first request', async () => {
    const { res, html, fetcher } = await open([photoRow()]);
    expect(meta(html, 'og:title')).toBe('Pottery class | Goooodstuff');
    expect(meta(html, 'og:description')).toBe('฿900 · Ari · Make a cup');
    expect(meta(html, 'og:url')).toBe('https://example.test/listings/pottery');
    expect(meta(html, 'og:image')).toContain('/listing-covers/a.jpg');
    expect(html).not.toContain('og:image:width');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html).toContain('rel="preload" as="image"');
    expect(html).toMatch(/<div id="root"><div[^>]*><img src=/);
    expect(res.headers.get('etag')).toBeNull();

    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain('/rest/v1/public_listings?');
    expect(String(url)).toContain('slug=eq.pottery');
    expect(init?.headers).toMatchObject({ apikey: 'anon-key' });
  });

  it('gives the date step its own words and address, and no hero', async () => {
    const { html } = await open([photoRow()], '/listings/pottery/book');
    expect(meta(html, 'og:title')).toBe('Pottery class | Goooodstuff');
    expect(meta(html, 'og:description')).toBe('Pick a date · ฿900 · Ari');
    expect(meta(html, 'og:url')).toBe(
      'https://example.test/listings/pottery/book',
    );
    expect(html).not.toContain('rel="preload"');
  });

  it.each([
    ['a Free Listing', { price: 0 }, 'Free · Ari · Make a cup'],
    [
      'Package Options',
      {
        pricing_options: [
          { id: 'a', name: 'One', price: 700, seatsPerUnit: 1 },
          { id: 'b', name: 'Two', price: 1200, seatsPerUnit: 2 },
        ],
      },
      'From ฿700 · Ari · Make a cup',
    ],
    ['empty parts', { neighborhood: '', tagline: ' ' }, '฿900'],
  ])('labels %s like a Listing card', async (_name, extra, text) => {
    const { html } = await open([photoRow(extra)]);
    expect(meta(html, 'og:description')).toBe(text);
  });

  it('writes Thai for a Thai reader while the flag is on', async () => {
    const thai = {
      headers: { 'accept-language': 'th' },
      flags: 'thai-language=true',
    };
    const detail = await open(
      [photoRow({ price: 0 })],
      '/listings/pottery',
      thai,
    );
    expect(detail.html).toContain('lang="th"');
    expect(meta(detail.html, 'og:description')).toBe('ฟรี · อารีย์ · Make a cup');
    const book = await open([photoRow()], '/listings/pottery/book', thai);
    expect(meta(book.html, 'og:description')).toMatch(/^เลือกวันที่ · ฿900/);
  });

  it.each([
    ['no photo', []],
    ['a data: photo', [{ url: 'data:image/png;base64,AAAA' }]],
  ])('uses the brand image for %s', async (_name, images) => {
    const { html } = await open([photoRow({ images })]);
    expect(meta(html, 'og:title')).toBe('Pottery class | Goooodstuff');
    expect(meta(html, 'og:image')).toBe(BRAND_IMAGE);
    expect(meta(html, 'og:image:width')).toBe('1200');
  });

  it('escapes Host text', async () => {
    const { html } = await open([
      photoRow({ title: '"><script>x</script>', tagline: '</title>' }),
    ]);
    expect(html).not.toContain('<script>x');
    expect(html.match(/<\/title>/g)).toHaveLength(1);
    expect(meta(html, 'og:title')).toContain('&quot;&gt;&lt;script&gt;');
  });

  it.each<[string, unknown[] | (() => Promise<Response>), number?]>([
    ['an unknown or deleted Listing', []],
    ['a Draft', [photoRow({ status: 'draft' })]],
    [
      'a Paid Listing of a Studio that is not Approved',
      [
        photoRow({
          studio: { id: 's1', name: 'S', verification_status: 'pending' },
        }),
      ],
    ],
    ['a failed read', async () => new Response('no', { status: 500 })],
    [
      'a network error',
      async () => {
        throw new Error('down');
      },
    ],
  ])('gives the brand card for %s', async (name, rows) => {
    const failed = name === 'a failed read' || name === 'a network error';
    for (const path of ['/listings/pottery', '/listings/pottery/book']) {
      const { res, html } = await open(rows, path);
      expect(res.status).toBe(failed ? 200 : 404);
      expect(meta(html, 'og:title')).toBe(BRAND);
      expect(meta(html, 'og:image')).toBe(BRAND_IMAGE);
      expect(meta(html, 'og:url')).toBe(`https://example.test${path}`);
      for (const secret of ['Pottery class', 'Make a cup', '900', 'a.jpg']) {
        expect(html).not.toContain(secret);
      }
    }
  });

  it('gives the brand card when the read is too slow', async () => {
    const fetcher = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(init.signal?.reason as Error),
          );
        }),
    );
    const started = Date.now();
    const res = await handleListingRequest(
      request('/listings/pottery'),
      env(),
      ctx(),
      fetcher,
    );
    expect(res.status).toBe(200);
    expect(meta(await res.text(), 'og:title')).toBe(BRAND);
    expect(Date.now() - started).toBeGreaterThanOrEqual(
      LISTING_TIMEOUT_MS - 50,
    );
  });

  it('serves the plain page when the rewrite throws', async () => {
    vi.stubGlobal(
      'HTMLRewriter',
      class {
        on() {
          throw new Error('boom');
        }
      },
    );
    const { html } = await open([photoRow()]);
    expect(html).toBe(PAGE);
  });

  it('answers HEAD with the same status', async () => {
    for (const [rows, status] of [
      [[photoRow()], 200],
      [[], 404],
    ] as const) {
      const res = await handleListingRequest(
        new Request('https://example.test/listings/pottery', {
          method: 'HEAD',
        }),
        env(),
        ctx(),
        async () => json(rows),
      );
      expect(res.status).toBe(status);
    }
  });

  it('gives a 404 for an address under /listings/ that has no screen', async () => {
    for (const path of [
      '/listings',
      '/listings/',
      '/listings/pottery/nope',
      '/listings/%E0%A4%A',
    ]) {
      const { res, html, fetcher } = await open([photoRow()], path);
      expect(res.status, path).toBe(404);
      expect(html).toBe(PAGE);
      expect(fetcher).not.toHaveBeenCalled();
    }
  });

  it('trims the slug as the app does', async () => {
    const { fetcher } = await open([photoRow()], '/listings/pottery%20');
    expect(String(fetcher.mock.calls[0][0])).toContain('slug=eq.pottery');
    expect(String(fetcher.mock.calls[0][0])).not.toContain('pottery+');
  });

  it('keeps 200 with no Supabase settings', async () => {
    const res = await handleListingRequest(
      request('/listings/pottery'),
      { ...env(), SUPABASE_URL: '' },
      ctx(),
      vi.fn(),
    );
    expect(res.status).toBe(200);
  });

  it('keeps /review and /pay plain, without a read', async () => {
    for (const path of ['/listings/pottery/review', '/listings/pottery/pay']) {
      const { res, html, fetcher } = await open([photoRow()], path);
      expect(res.status).toBe(200);
      expect(html).toBe(PAGE);
      expect(fetcher).not.toHaveBeenCalled();
    }
  });
});
