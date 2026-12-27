import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_TITLE } from '../../../shared/utils/pageTitle';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import { CRAWLER_TIMEOUT_MS, previewWait } from '../../../worker/linkCrawler';
import {
  LISTING_TIMEOUT_MS,
  handleListingRequest,
} from '../../../worker/listing';
import { STUDIO_TIMEOUT_MS, handleStudioRequest } from '../../../worker/studio';
import { FakeHTMLRewriter } from './htmlRewriter';

const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const LINE_CRAWLER = 'facebookexternalhit/1.1;line-poker/1.0';
const FACEBOOK_CRAWLER =
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

const CRAWLERS = [
  ['LINE', LINE_CRAWLER],
  ['Facebook and Messenger', FACEBOOK_CRAWLER],
  ['WhatsApp on Android', 'WhatsApp/2.22.20.72 A'],
  ['WhatsApp on iOS', 'WhatsApp/2.22.19.78 I'],
  ['WhatsApp on the web', 'WhatsApp/2.2236.3 N'],
  ['X', 'Twitterbot/1.0'],
  ['Slack', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)'],
  [
    'Discord',
    'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  ],
  ['Telegram', 'TelegramBot (like TwitterBot)'],
  [
    'LinkedIn',
    'LinkedInBot/1.0 (compatible; Mozilla/5.0; +http://www.linkedin.com)',
  ],
  [
    'iMessage',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  ],
];

const PEOPLE: [string, string | null][] = [
  ['no user agent', null],
  ['an empty user agent', ''],
  ['Safari', SAFARI],
  ['the LINE in-app browser', `${SAFARI} Line/14.1.0`],
  [
    'the Facebook in-app browser',
    `${SAFARI} [FBAN/FBIOS;FBAV/480.0.0.0;FBBV/1]`,
  ],
  [
    'the Messenger in-app browser',
    `${SAFARI} [FB_IAB/Orca-Android;FBAV/480.0]`,
  ],
  ['the Instagram in-app browser', `${SAFARI} Instagram 340.0.0.0`],
  ['the LinkedIn in-app browser', `${SAFARI} [LinkedInApp]/9.30.1`],
  ['the X in-app browser', `${SAFARI} Twitter for iPhone/10.60`],
  ['an app that only names WhatsApp', `${SAFARI} WhatsApp/2.24.1`],
];

const request = (path: string, userAgent: string | null) =>
  new Request(`https://example.test${path}`, {
    headers: userAgent === null ? {} : { 'User-Agent': userAgent },
  });

describe('previewWait', () => {
  it.each(CRAWLERS)('gives the %s crawler the long limit', (_name, ua) => {
    expect(previewWait(request('/', ua), 1_000)).toEqual({
      crawler: true,
      timeoutMs: CRAWLER_TIMEOUT_MS,
    });
  });

  it.each(PEOPLE)('keeps the short limit for %s', (_name, ua) => {
    expect(previewWait(request('/', ua), 1_000)).toEqual({
      crawler: false,
      timeoutMs: 1_000,
    });
  });
});

const PAGE =
  '<!doctype html><html><head><meta name="description" content="Global" /><title>Goooodstuff</title></head><body><div id="root"></div></body></html>';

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

const LISTING_ROW = {
  id: 'l1',
  studio_id: 's1',
  slug: 'pottery',
  title: 'Pottery class',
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
  images: [],
  status: 'published',
  rating_avg: 0,
  review_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  studio: { id: 's1', name: 'S', verification_status: 'approved' },
  sessions: [],
};
const STUDIO_ROW = {
  slug: 'clay-room',
  name: 'Clay Room',
  bio: 'Small classes.',
  primary_neighborhood: 'Ari',
};

function slowSupabase(delayMs: number, visible = true): typeof fetch {
  return (input, init) =>
    new Promise((resolve, reject) => {
      const rows = !visible
        ? []
        : String(input).includes('/studios?')
          ? [STUDIO_ROW]
          : [LISTING_ROW];
      const timer = setTimeout(
        () => resolve(new Response(JSON.stringify(rows))),
        delayMs,
      );
      init?.signal?.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(init.signal?.reason as Error);
      });
    });
}

const PAGES = [
  ['/listings/pottery', handleListingRequest, 'Pottery class'],
  ['/listings/pottery/book', handleListingRequest, 'Pottery class'],
  ['/studios/clay-room', handleStudioRequest, 'Clay Room'],
] as const;

describe.each(PAGES)('the read wait of %s', (path, handle, name) => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
    // The native timer of AbortSignal.timeout ignores fake timers
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(
        () => controller.abort(new DOMException('slow', 'TimeoutError')),
        ms,
      );
      return controller.signal;
    });
    clearFeatureFlagCache();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // Gives the page and how long the Worker took to answer
  async function open(ua: string | null, delayMs: number, visible = true) {
    const started = Date.now();
    let took = -1;
    const response = handle(
      request(path, ua),
      env(),
      { waitUntil: () => {} },
      slowSupabase(delayMs, visible),
    ).then((res) => {
      took = Date.now() - started;
      return res;
    });
    await vi.advanceTimersByTimeAsync(10_000);
    const res = await response;
    return { status: res.status, html: await res.text(), took };
  }

  it.each([LINE_CRAWLER, FACEBOOK_CRAWLER])(
    'waits for a slow read for %s',
    async (ua) => {
      const { status, html, took } = await open(ua, 2_000);
      expect(status).toBe(200);
      expect(html).toContain(name);
      expect(took).toBe(2_000);
    },
  );

  it.each(PEOPLE)('gives up after 1 second for %s', async (_name, ua) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { status, html, took } = await open(ua, 2_000);
    const limit = path.startsWith('/studios')
      ? STUDIO_TIMEOUT_MS
      : LISTING_TIMEOUT_MS;
    expect(limit).toBe(1_000);
    expect(status).toBe(200);
    expect(html).toContain(
      `<meta property="og:title" content="${BRAND_TITLE}">`,
    );
    expect(html).not.toContain(name);
    expect(took).toBe(limit);
    expect(JSON.parse(String(warn.mock.calls[0][0]))).toMatchObject({
      errorName: 'TimeoutError',
      crawler: false,
      timeoutMs: 1_000,
    });
  });

  it('gives a crawler the fallback with status 200 after 4 seconds', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { status, html, took } = await open(LINE_CRAWLER, 5_000);
    expect(status).toBe(200);
    expect(html).toContain(
      `<meta property="og:title" content="${BRAND_TITLE}">`,
    );
    expect(html).not.toContain(name);
    expect(took).toBe(4_000);
    expect(JSON.parse(String(warn.mock.calls[0][0]))).toMatchObject({
      crawler: true,
      timeoutMs: 4_000,
    });
  });

  it.each([
    ['a crawler', LINE_CRAWLER, 2_000],
    ['a person', SAFARI, 100],
  ])('gives %s a 404 for a page the public cannot see', async (_n, ua, ms) => {
    expect((await open(ua, ms, false)).status).toBe(404);
  });
});
