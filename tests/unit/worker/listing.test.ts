import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDiscoverCache } from '../../../worker/discover';
import {
  buildHeroPreload,
  handleListingRequest,
  matchListingSlug,
} from '../../../worker/listing';
import {
  LISTING_HERO_SIZES,
  getActivityImageSrcSet,
} from '../../../src/utils/responsiveImage';

const PAGE =
  '<!doctype html><html><head><meta charset="UTF-8" /></head><body><div id="root"></div></body></html>';

class FakeHTMLRewriter {
  private append = '';
  private root = '';
  private after = '';
  on(selector: string, handler: { element(el: unknown): void }) {
    handler.element({
      append: (html: string) => {
        this.append += html;
      },
      setInnerContent: (html: string) => {
        this.root = html;
      },
      after: (html: string) => {
        this.after = html;
      },
    });
    void selector;
    return this;
  }
  transform(res: Response): Response {
    const extra = this.append;
    const root = this.root;
    const after = this.after;
    return new Response(
      new ReadableStream({
        async start(controller) {
          const text = (await res.text())
            .replace('</head>', `${extra}</head>`)
            .replace(
              '<div id="root"></div>',
              `<div id="root">${root}</div>${after}`,
            );
          controller.enqueue(new TextEncoder().encode(text));
          controller.close();
        },
      }),
      { status: res.status, headers: res.headers },
    );
  }
}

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

describe('matchListingSlug', () => {
  it('matches only the detail page', () => {
    expect(matchListingSlug('/listings/pottery')).toBe('pottery');
    expect(matchListingSlug('/listings/pottery/')).toBe('pottery');
    expect(matchListingSlug('/listings/a%20b')).toBe('a b');
    expect(matchListingSlug('/listings/pottery/book')).toBeNull();
    expect(matchListingSlug('/listings/')).toBeNull();
    expect(matchListingSlug('/listings')).toBeNull();
    expect(matchListingSlug('/discover')).toBeNull();
    expect(matchListingSlug('/listings/%E0%A4%A')).toBeNull();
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

describe('handleListingRequest', () => {
  beforeEach(() => {
    resetDiscoverCache();
    vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('passes through on a cold cache and warms it for the next request', async () => {
    const fetcher = vi.fn(async () => json([row('pottery')]));
    const c = ctx();
    const e = env();
    const first = await handleListingRequest(
      request('/listings/pottery'),
      e,
      c,
      fetcher,
    );
    expect(await first.text()).toBe(PAGE);
    await Promise.all(c.pending);

    const second = await handleListingRequest(
      request('/listings/pottery'),
      e,
      c,
      fetcher,
    );
    const html = await second.text();
    expect(html).toContain('rel="preload" as="image"');
    expect(html).toMatch(
      /<div id="root"><div[^>]*><img src="\/images\/activities\/pottery-1.webp"/,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('serves the page unchanged when the slug is unknown or Supabase is empty', async () => {
    const fetcher = vi.fn(async () => json([row('pottery')]));
    const c = ctx();
    const e = env();
    await handleListingRequest(request('/listings/pottery'), e, c, fetcher);
    await Promise.all(c.pending);
    const res = await handleListingRequest(
      request('/listings/nope'),
      e,
      c,
      fetcher,
    );
    expect(await res.text()).toBe(PAGE);
  });

  it('serves the plain request when the rewrite throws', async () => {
    vi.stubGlobal(
      'HTMLRewriter',
      class {
        on() {
          throw new Error('boom');
        }
      },
    );
    const fetcher = vi.fn(async () => json([row('pottery')]));
    const c = ctx();
    const e = env();
    await handleListingRequest(request('/listings/pottery'), e, c, fetcher);
    await Promise.all(c.pending);
    const res = await handleListingRequest(
      request('/listings/pottery'),
      e,
      c,
      fetcher,
    );
    expect(await res.text()).toBe(PAGE);
  });
});

describe('handleListingRequest sub-routes', () => {
  it('hands other /listings paths to the assets', async () => {
    const e = env();
    const res = await handleListingRequest(
      request('/listings/pottery/book'),
      e,
      ctx(),
    );
    expect(await res.text()).toBe(PAGE);
    expect(e.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });
});
