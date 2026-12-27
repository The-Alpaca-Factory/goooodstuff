import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_DESCRIPTION, brandPreview } from '../../../worker/brandPreview';
import {
  handleDiscoverRequest,
  handleRootRequest,
  resetDiscoverCache,
} from '../../../worker/discover';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import { BRAND_TITLE } from '../../../shared/utils/pageTitle';
import { FakeHTMLRewriter } from './htmlRewriter';

const INDEX = readFileSync('index.html', 'utf8');
const PAGE = `<html lang="en"><head><meta name="description" content="Global"><title>${BRAND_TITLE}</title></head><body><div id="root"></div></body></html>`;

const env = () => ({
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  FLAG_OVERRIDES: 'thai-language=true',
  ASSETS: {
    fetch: vi.fn(
      async () =>
        new Response(PAGE, { headers: { 'Content-Type': 'text/html' } }),
    ),
  } as unknown as Fetcher,
});
const ctx = { waitUntil: () => {} };
const noRows = async () => new Response('[]');

beforeEach(() => {
  resetDiscoverCache();
  clearFeatureFlagCache();
  vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter);
});
afterEach(() => vi.unstubAllGlobals());

describe('brand card', () => {
  it('uses the words of index.html', () => {
    expect(INDEX).toContain(`content="${BRAND_DESCRIPTION.en}"`);
    expect(INDEX).toContain(`<title>${BRAND_TITLE}</title>`);
  });

  it('keeps the requested path and drops the query', () => {
    expect(
      brandPreview('https://example.test/discover?q=x', 'en'),
    ).toMatchObject({
      url: 'https://example.test/discover',
      image: 'https://example.test/images/preview-default.png',
      imageWidth: 1200,
      imageHeight: 630,
    });
  });

  describe.each([
    ['home', '/', handleRootRequest],
    ['Discover', '/discover', handleDiscoverRequest],
  ])('on %s', (_name, path, handle) => {
    const open = async (headers: Record<string, string>) => {
      const res = await handle(
        new Request(`https://example.test${path}`, { headers }),
        env(),
        ctx,
        noRows,
      );
      return { res, html: await res.text() };
    };

    it('has each tag once', async () => {
      const { html } = await open({ accept: 'text/html' });
      expect(html).toContain(
        `<meta property="og:title" content="${BRAND_TITLE}">`,
      );
      expect(html.match(/<title>/g)).toHaveLength(1);
      expect(html.match(/name="description"/g)).toHaveLength(1);
    });

    it('writes Thai for a Thai reader', async () => {
      const { html } = await open({
        accept: 'text/html',
        'accept-language': 'th',
      });
      expect(html).toContain(BRAND_DESCRIPTION.th);
    });
  });

  it('is in the home answer for */*, in English and with no Vary', async () => {
    const res = await handleRootRequest(
      new Request('https://example.test/', {
        headers: { accept: '*/*', 'accept-language': 'th' },
      }),
      env(),
      ctx,
      noRows,
    );
    const html = await res.text();
    expect(html).toContain('<html lang="en">');
    expect(html).toContain(BRAND_DESCRIPTION.en);
    expect(res.headers.get('vary')).toBeNull();
  });
});
