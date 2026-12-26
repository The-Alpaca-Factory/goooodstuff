import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import { buildPreviewTags, shortenText } from '../../../worker/preview';
import {
  STUDIO_TIMEOUT_MS,
  handleStudioRequest,
  matchStudioSlug,
} from '../../../worker/studio';

const PAGE =
  '<!doctype html><html lang="en"><head><meta name="description" content="Global" /><title>Goooodstuff</title></head><body><div id="root"></div></body></html>';

// Node has no HTMLRewriter; this stand-in covers the selectors the Worker uses.
class FakeHTMLRewriter {
  private edits: Array<(html: string) => string> = [];
  on(selector: string, handler: { element(el: unknown): void }) {
    handler.element({
      remove: () => {
        this.edits.push((html) =>
          html.replace(/<meta name="description"[^>]*>/, ''),
        );
      },
      replace: (content: string) => {
        this.edits.push((html) =>
          html.replace(/<title>[^<]*<\/title>/, () => content),
        );
      },
      setAttribute: (name: string, value: string) => {
        this.edits.push((html) =>
          html.replace('<html lang="en">', `<html ${name}="${value}">`),
        );
      },
    });
    void selector;
    return this;
  }
  transform(res: Response): Response {
    const edits = this.edits;
    return new Response(
      new ReadableStream({
        async start(controller) {
          const text = edits.reduce(
            (html, edit) => edit(html),
            await res.text(),
          );
          controller.enqueue(new TextEncoder().encode(text));
          controller.close();
        },
      }),
      res,
    );
  }
}

const STUDIO = {
  slug: 'clay-room',
  name: 'Clay Room',
  bio: 'Small classes.\nIn Ari.',
  primary_neighborhood: 'Ari',
};

function listing(id: string, cover: string | null, startsAt: string | null) {
  return {
    id,
    studio_id: 's1',
    slug: id,
    title: `Title ${id}`,
    tagline: 't',
    category: 'Craft',
    custom_category_label: null,
    neighborhood: 'Ari',
    meeting_point: 'm',
    price: 0,
    youth_allowed: false,
    youth_price: null,
    duration_hours: 2,
    max_group_size: 8,
    images: cover ? [{ url: cover, alt: 'x' }] : [],
    status: 'published',
    rating_avg: 0,
    review_count: 0,
    created_at: '2026-01-01T00:00:00Z',
    studio: { id: 's1', name: 'Clay Room', verification_status: 'approved' },
    sessions: startsAt
      ? [
          {
            id: `s-${id}`,
            listing_id: id,
            starts_at: startsAt,
            ends_at: startsAt,
            capacity: 8,
            booked_seats: 8,
            status: 'full',
          },
        ]
      : [],
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function supabase(studios: unknown[], listings: unknown[] = []) {
  return vi.fn<typeof fetch>(async (input) =>
    json(String(input).includes('/studios?') ? studios : listings),
  );
}

const env = () => ({
  SUPABASE_URL: 'https://proj.supabase.co/',
  SUPABASE_ANON_KEY: 'anon-key',
  ASSETS: {
    fetch: vi.fn(
      async () =>
        new Response(PAGE, {
          headers: { 'Content-Type': 'text/html', ETag: '"abc"' },
        }),
    ),
  } as unknown as Fetcher,
});

const ctx = { waitUntil: () => {} };

async function open(
  fetcher: typeof fetch,
  path = '/studios/clay-room',
  init?: RequestInit,
) {
  const res = await handleStudioRequest(
    new Request(`https://example.test${path}`, init),
    env(),
    ctx,
    fetcher,
  );
  return { res, html: await res.text() };
}

const meta = (html: string, key: string) =>
  new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)">`).exec(
    html,
  )?.[1];

beforeEach(() => {
  vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
  clearFeatureFlagCache();
});
afterEach(() => vi.unstubAllGlobals());

describe('matchStudioSlug', () => {
  it('takes only the characters a slug can hold', () => {
    expect(matchStudioSlug('/studios/clay-room-1')).toBe('clay-room-1');
    expect(matchStudioSlug('/studios/clay-room/')).toBe('clay-room');
    expect(matchStudioSlug('/studios/')).toBeNull();
    expect(matchStudioSlug('/studios/a/b')).toBeNull();
    expect(matchStudioSlug('/studios/a%26select=*')).toBeNull();
  });
});

describe('shortenText', () => {
  it('joins lines and leaves a short text whole', () => {
    expect(shortenText(' a\n\n b ')).toBe('a b');
  });

  it('cuts a long text between words', () => {
    const short = shortenText('word '.repeat(100));
    expect(short.length).toBeLessThanOrEqual(160);
    expect(short.endsWith('word…')).toBe(true);
  });

  it('keeps emoji and Thai marks whole when there is no space', () => {
    expect(shortenText('👩‍🎨'.repeat(200))).toBe(`${'👩‍🎨'.repeat(159)}…`);
    expect(shortenText('ที่'.repeat(200))).toBe(`${'ที่'.repeat(159)}…`);
  });

  it('reads only the start of a very long text', () => {
    const segment = vi.spyOn(Intl.Segmenter.prototype, 'segment');
    expect(shortenText('word '.repeat(200_000))).toMatch(/word…$/);
    expect(segment.mock.calls[0][0].length).toBeLessThanOrEqual(4000);
    segment.mockRestore();
  });
});

describe('handleStudioRequest', () => {
  it('writes one title and description and the preview tags', async () => {
    const fetcher = supabase(
      [STUDIO],
      [
        listing('later', '/images/later.webp', '2099-02-01T00:00:00Z'),
        listing('past-only', '/images/none.webp', null),
        listing(
          'next',
          'https://proj.supabase.co/storage/v1/object/public/listing-covers/a.jpg',
          '2099-01-01T00:00:00Z',
        ),
      ],
    );
    const { res, html } = await open(
      fetcher,
      '/studios/clay-room?from=%2Fsaved',
    );

    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<title>Clay Room | Goooodstuff</title>');
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(meta(html, 'description')).toBe('Small classes. In Ari.');
    expect(meta(html, 'og:title')).toBe('Clay Room | Goooodstuff');
    expect(meta(html, 'og:description')).toBe('Small classes. In Ari.');
    expect(meta(html, 'og:type')).toBe('website');
    expect(meta(html, 'og:url')).toBe('https://example.test/studios/clay-room');
    expect(meta(html, 'og:image')).toBe(
      'https://proj.supabase.co/storage/v1/object/public/listing-covers/a.jpg',
    );
    expect(meta(html, 'twitter:card')).toBe('summary_large_image');
    expect(res.headers.get('etag')).toBeNull();
    expect(res.headers.get('vary')).toContain('Accept-Language');
  });

  it('reads only public columns, with the anon key', async () => {
    const fetcher = supabase([STUDIO]);
    await open(fetcher);
    const urls = fetcher.mock.calls.map(([input]) => new URL(String(input)));
    expect(urls.map((url) => url.pathname)).toEqual([
      '/rest/v1/studios',
      '/rest/v1/public_listings',
    ]);
    expect(urls[0].searchParams.get('select')).toBe(
      'slug,name,bio,primary_neighborhood',
    );
    expect(urls[1].searchParams.get('studio.slug')).toBe('eq.clay-room');
    for (const [, init] of fetcher.mock.calls) {
      expect(init?.headers).toMatchObject({
        apikey: 'anon-key',
        Authorization: 'Bearer anon-key',
      });
    }
  });

  it('keeps a cover photo and gives no size for it', async () => {
    const { html } = await open(
      supabase(
        [STUDIO],
        [listing('a', '/images/a.webp', '2099-01-01T00:00:00Z')],
      ),
    );
    expect(meta(html, 'og:image')).toBe('https://example.test/images/a.webp');
    expect(html).not.toContain('og:image:width');
    expect(html).not.toContain('og:image:height');
  });

  it.each([
    ['there is no upcoming Session', []],
    [
      'the cover is a data: URL',
      [listing('a', 'data:image/png;base64,AAAA', '2099-01-01T00:00:00Z')],
    ],
  ])('uses the brand image with its size when %s', async (_, listings) => {
    const { html } = await open(supabase([STUDIO], listings));
    expect(meta(html, 'og:image')).toBe(
      'https://example.test/images/preview-default.png',
    );
    expect(meta(html, 'og:image:width')).toBe('1200');
    expect(meta(html, 'og:image:height')).toBe('630');
  });

  it('ships the brand image at the size the tags give', () => {
    const png = readFileSync('public/images/preview-default.png');
    // The PNG header holds the width at byte 16 and the height at byte 20
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.byteLength).toBeLessThan(300 * 1024);
  });

  it('gives no size when only one side is known', () => {
    const preview = { title: 't', description: 'd', url: 'u', image: 'i' };
    for (const size of [{ imageWidth: 1200 }, { imageHeight: 630 }]) {
      expect(buildPreviewTags({ ...preview, ...size })).not.toContain(
        'og:image:',
      );
    }
  });

  it('makes a sentence when there is no bio, in the reader language', async () => {
    const studio = { ...STUDIO, bio: '  ' };
    const { html } = await open(supabase([studio]));
    expect(meta(html, 'description')).toBe(
      'See the upcoming sessions of Clay Room in Ari.',
    );

    const flags = supabase([studio]);
    const thai = await handleStudioRequest(
      new Request('https://example.test/studios/clay-room', {
        headers: { cookie: 'goooodstuff_lang=th' },
      }),
      { ...env(), ENVIRONMENT: 'dev', FLAG_OVERRIDES: 'thai-language=true' },
      ctx,
      flags,
    );
    const thaiHtml = await thai.text();
    expect(thaiHtml).toContain('<html lang="th">');
    expect(meta(thaiHtml, 'description')).toBe(
      'ดูรอบที่กำลังจะถึงของ Clay Room ย่านอารีย์',
    );
  });

  it('escapes the name and the bio', async () => {
    const { html } = await open(
      supabase([
        {
          ...STUDIO,
          name: 'A "B" <i> & $&',
          bio: '</script><script>alert(1)</script>"><meta property="og:image">',
        },
      ]),
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<i>');
    expect(html.match(/property="og:image"/g)).toHaveLength(1);
    expect(meta(html, 'og:title')).toBe(
      'A &quot;B&quot; &lt;i&gt; &amp; $&amp; | Goooodstuff',
    );
    expect(meta(html, 'description')).toContain('&lt;/script&gt;');
  });

  it('serves the plain page for a Studio the public cannot see', async () => {
    const { html } = await open(supabase([]));
    expect(html).toBe(PAGE);
  });

  it('serves the plain page when a read fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failures: (typeof fetch)[] = [
      async () => json({ message: 'no' }, 500),
      async () => Promise.reject(new Error('offline')),
      async () => new Response('not json'),
      async (input) =>
        String(input).includes('/studios?') ? json([STUDIO]) : json({}, 400),
    ];
    for (const fetcher of failures) {
      expect((await open(fetcher)).html).toBe(PAGE);
    }
    vi.restoreAllMocks();
  });

  it('serves the plain page when a read is slower than the timeout', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const hang: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason),
        );
      });
    const started = Date.now();
    expect((await open(hang)).html).toBe(PAGE);
    expect(Date.now() - started).toBeLessThan(STUDIO_TIMEOUT_MS + 500);
    vi.restoreAllMocks();
  });

  it('reads nothing for another method', async () => {
    const fetcher = supabase([STUDIO]);
    await open(fetcher, '/studios/clay-room', { method: 'POST' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('gives a 404 for a Studio the public cannot see, also for HEAD', async () => {
    for (const method of ['GET', 'HEAD']) {
      const { res, html } = await open(supabase([]), '/studios/clay-room', {
        method,
      });
      expect(res.status).toBe(404);
      expect(html).toBe(PAGE);
    }
  });

  it('gives a 404 with no read for an address no Studio can have', async () => {
    const fetcher = supabase([STUDIO]);
    for (const path of ['/studios', '/studios/a/b', '/studios/Clay_Room']) {
      expect((await open(fetcher, path)).res.status, path).toBe(404);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('keeps 200 when a read fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const failing of ['/studios?', '/public_listings?']) {
      const { res } = await open(async (input) =>
        String(input).includes(failing) ? json({}, 500) : json([STUDIO]),
      );
      expect(res.status, failing).toBe(200);
    }
    vi.restoreAllMocks();
  });
});
