import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  handleWelcomeRequest,
  resetDiscoverCache,
} from '../../../worker/discover';
import { handleListingRequest } from '../../../worker/listing';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';

// Node has no HTMLRewriter; this stand-in covers setting `lang` on `<html>`.
class FakeHTMLRewriter {
  private lang = '';
  on(selector: string, handler: { element(el: unknown): void }) {
    if (selector === 'html') {
      handler.element({
        setAttribute: (_name: string, value: string) => {
          this.lang = value;
        },
      });
    }
    return this;
  }
  transform(res: Response): Response {
    const lang = this.lang;
    return new Response(
      new ReadableStream({
        async start(controller) {
          const text = await res.text();
          controller.enqueue(
            new TextEncoder().encode(
              lang ? text.replace('lang="en"', `lang="${lang}"`) : text,
            ),
          );
          controller.close();
        },
      }),
      { status: res.status, headers: res.headers },
    );
  }
}

const PAGE = '<html lang="en"><head></head><body></body></html>';
const env = (flags = 'thai-language=true') => ({
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  FLAG_OVERRIDES: flags,
  ASSETS: {
    fetch: vi.fn(
      async () =>
        new Response(PAGE, { headers: { 'Content-Type': 'text/html' } }),
    ),
  } as unknown as Fetcher,
});
const ctx = { waitUntil: () => {} };
const noRows = async () => new Response('[]');
const thai = (path: string, headers: Record<string, string> = {}) =>
  new Request(`https://example.test${path}`, {
    headers: {
      'accept-language': 'th-TH',
      accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      ...headers,
    },
  });

describe.each([
  ['Welcome', '/', handleWelcomeRequest],
  ['Listing', '/listings/pottery', handleListingRequest],
])('%s page language', (_name, path, handle) => {
  beforeEach(() => {
    resetDiscoverCache();
    clearFeatureFlagCache();
    vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts in Thai for a Thai reader while the flag is on', async () => {
    const res = await handle(thai(path), env(), ctx, noRows);
    expect(await res.text()).toContain('<html lang="th">');
    expect(res.headers.get('vary')).toContain('Cookie, Accept-Language');
  });

  it('stays English with the flag off', async () => {
    const res = await handle(thai(path), env(''), ctx, noRows);
    expect(await res.text()).toContain('<html lang="en">');
    expect(res.headers.get('vary')).toContain('Cookie, Accept-Language');
  });
});

describe('the offline shell', () => {
  beforeEach(() => {
    clearFeatureFlagCache();
    vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each<[string, Record<string, string>]>([
    ['the precache request', { accept: '*/*', 'sec-fetch-mode': 'cors' }],
    ['a request with no Sec-Fetch-Mode or page Accept', { accept: '*/*' }],
  ])('is plain for %s', async (_name, headers) => {
    const res = await handleWelcomeRequest(
      thai('/', headers),
      env(),
      ctx,
      noRows,
    );
    expect(await res.text()).toContain('<html lang="en">');
    expect(res.headers.get('vary')).toBeNull();
  });

  it('goes by Accept, not Sec-Fetch-Mode, for a page load', async () => {
    const req = thai('/', { 'sec-fetch-mode': 'same-origin' });
    const res = await handleWelcomeRequest(req, env(), ctx, noRows);
    expect(await res.text()).toContain('<html lang="th">');
    expect(res.headers.get('vary')).toBe('Cookie, Accept-Language, Accept');
  });
});
