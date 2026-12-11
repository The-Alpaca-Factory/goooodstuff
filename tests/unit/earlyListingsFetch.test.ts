import { describe, expect, it } from 'vitest';
import { earlyListingsFetch } from '../../vite-plugins/earlyListingsFetch';
import { buildDiscoverListingsParams } from '../../src/services/listingCardQuery';

type HtmlHook = () =>
  | { tag: string; children: string; injectTo: string }[]
  | undefined;

function run(url?: string, key?: string) {
  const plugin = earlyListingsFetch(url, key);
  return (plugin.transformIndexHtml as unknown as HtmlHook)();
}

describe('earlyListingsFetch', () => {
  it('injects nothing without Supabase config', () => {
    expect(run(undefined, undefined)).toBeUndefined();
    expect(run('https://x.supabase.co', '')).toBeUndefined();
  });

  it('injects an inline script that requests published listings', () => {
    const [tag] = run('https://x.supabase.co/', 'anon')!;
    expect(tag.injectTo).toBe('head-prepend');
    expect(tag.children).toContain('https://x.supabase.co/rest/v1/listings?');
    expect(tag.children).toContain('window.__earlyListings');
    expect(tag.children).toContain('status=eq.published');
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
