import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  addScriptHashToHeaders,
  buildEarlyListingsScript,
  earlyListingsFetch,
  scriptHashSource,
} from '../../vite-plugins/earlyListingsFetch';
import { buildDiscoverListingsParams } from '../../shared/services/listingCardQuery';

type HtmlHook = { handler: (html: string) => string | undefined };

const PAGE =
  '<html><head><meta charset="UTF-8" /><title>x</title></head></html>';

function transform(url?: string, key?: string, base = '/') {
  const plugin = earlyListingsFetch(url, key);
  (plugin.configResolved as unknown as (c: object) => void)({
    base,
    root: '.',
    build: { outDir: 'dist' },
  });
  return (plugin.transformIndexHtml as unknown as HtmlHook).handler(PAGE);
}

function inject(url?: string, key?: string, base = '/') {
  const html = transform(url, key, base);
  if (!html) return undefined;
  const children = /<script data-early-listings>(.*)<\/script>/s.exec(html)![1];
  return [{ children }];
}

describe('earlyListingsFetch', () => {
  it('injects nothing without Supabase config', () => {
    expect(inject(undefined, undefined)).toBeUndefined();
    expect(inject('https://x.supabase.co', '')).toBeUndefined();
    expect(buildEarlyListingsScript('', 'anon')).toBeNull();
  });

  it('injects an inline script that requests published listings', () => {
    const [tag] = inject('https://x.supabase.co/', 'anon')!;
    expect(tag.children).toContain(
      'https://x.supabase.co/rest/v1/public_listings?',
    );
    expect(tag.children).toContain('window.__earlyListings');
    expect(tag.children).toContain('status=eq.published');
  });

  it('places the script after the charset meta', () => {
    const html = transform('https://x.supabase.co', 'anon')!;
    expect(html.indexOf('<meta charset')).toBeLessThan(
      html.indexOf('<script data-early-listings>'),
    );
    expect(html.indexOf('<meta charset')).toBeLessThan(1024);
  });

  it('does not use custom request headers, so no CORS preflight is needed', () => {
    const [tag] = inject('https://x.supabase.co', 'anon')!;
    expect(tag.children).not.toContain('headers');
    expect(tag.children).toContain('apikey=anon');
  });

  it('hashes the exact injected script', () => {
    const [tag] = inject('https://x.supabase.co', 'anon')!;
    const expected = `'sha256-${createHash('sha256').update(tag.children).digest('base64')}'`;
    expect(scriptHashSource(tag.children)).toBe(expected);
  });
});

describe('route guard', () => {
  function run(pathname: string, base?: string) {
    const [tag] = inject('https://x.supabase.co', 'anon', base)!;
    const fetchMock = vi.fn(() => new Promise(() => {}));
    const win: { __earlyListings?: unknown } = {};
    new Function('window', 'location', 'fetch', tag.children)(
      win,
      { pathname },
      fetchMock,
    );
    return { calls: fetchMock.mock.calls.length, win };
  }

  it('fetches on /discover and its trailing-slash form', () => {
    expect(run('/discover').calls).toBe(1);
    expect(run('/discover/').calls).toBe(1);
    expect(run('/discover').win.__earlyListings).toBeDefined();
  });

  it.each(['/', '/listings/pottery', '/bookings', '/profile', '/login'])(
    'does not fetch on %s',
    (path) => {
      const { calls, win } = run(path);
      expect(calls).toBe(0);
      expect(win.__earlyListings).toBeUndefined();
    },
  );

  it('follows the base path', () => {
    expect(run('/app/discover', '/app/').calls).toBe(1);
    expect(run('/discover', '/app/').calls).toBe(0);
  });
});

describe('addScriptHashToHeaders', () => {
  const headers = readFileSync('public/_headers', 'utf8');

  it('adds the hash to script-src only and keeps every other line', () => {
    const hash = "'sha256-abc='";
    const patched = addScriptHashToHeaders(headers, hash);
    expect(patched).toMatch(new RegExp(`script-src [^;]*${hash};`));
    expect(patched.replace(` ${hash}`, '')).toBe(headers);
  });

  it('returns null when there is no script-src to patch', () => {
    expect(addScriptHashToHeaders('/*\n  X-A: b\n', "'sha256-x='")).toBeNull();
  });

  it('is idempotent', () => {
    const once = addScriptHashToHeaders(headers, "'sha256-abc='")!;
    expect(addScriptHashToHeaders(once, "'sha256-abc='")).toBe(once);
  });
});

describe('buildDiscoverListingsParams', () => {
  it('filters upcoming sessions from the given time and limits the page', () => {
    const params = buildDiscoverListingsParams(
      new Date('2026-01-02T03:04:05.000Z'),
    );
    expect(params.get('sessions.starts_at')).toBe(
      'gte.2026-01-02T03:04:05.000Z',
    );
    expect(params.get('limit')).toBe('50');
    expect(params.get('select')).not.toMatch(/\s/);
  });
});
