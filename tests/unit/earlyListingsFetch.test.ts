import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  addScriptHashToHeaders,
  buildEarlyListingsScript,
  earlyListingsFetch,
  scriptHashSource,
} from '../../vite-plugins/earlyListingsFetch';
import { buildDiscoverListingsParams } from '../../src/services/listingCardQuery';

type HtmlHook = () =>
  | { tag: string; children: string; injectTo: string }[]
  | undefined;

function inject(url?: string, key?: string) {
  const plugin = earlyListingsFetch(url, key);
  return (plugin.transformIndexHtml as unknown as HtmlHook)();
}

describe('earlyListingsFetch', () => {
  it('injects nothing without Supabase config', () => {
    expect(inject(undefined, undefined)).toBeUndefined();
    expect(inject('https://x.supabase.co', '')).toBeUndefined();
    expect(buildEarlyListingsScript('', 'anon')).toBeNull();
  });

  it('injects an inline script that requests published listings', () => {
    const [tag] = inject('https://x.supabase.co/', 'anon')!;
    expect(tag.injectTo).toBe('head-prepend');
    expect(tag.children).toContain('https://x.supabase.co/rest/v1/listings?');
    expect(tag.children).toContain('window.__earlyListings');
    expect(tag.children).toContain('status=eq.published');
  });

  it('hashes the exact injected script', () => {
    const [tag] = inject('https://x.supabase.co', 'anon')!;
    const expected = `'sha256-${createHash('sha256').update(tag.children).digest('base64')}'`;
    expect(scriptHashSource(tag.children)).toBe(expected);
  });
});

describe('addScriptHashToHeaders', () => {
  const headers = readFileSync('public/_headers', 'utf8');

  it('adds the hash to script-src only and keeps every other line', () => {
    const hash = "'sha256-abc='";
    const patched = addScriptHashToHeaders(headers, hash);
    expect(patched).toContain(`script-src 'self' ${hash};`);
    expect(patched.replace(` ${hash}`, '')).toBe(headers);
  });

  it('leaves headers unchanged when there is no CSP', () => {
    expect(addScriptHashToHeaders('/*\n  X-A: b\n', "'sha256-x='")).toBe(
      '/*\n  X-A: b\n',
    );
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
