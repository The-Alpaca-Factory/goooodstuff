import { describe, expect, it } from 'vitest';
import {
  findBundlePath,
  isSpaShell,
  smokeCheck,
  supabaseListingsUrl,
} from '../../scripts/smoke-check.ts';

const shell =
  '<html><body><div id="root"></div><script type="module" src="/assets/index-abc.js"></script></body></html>';

describe('findBundlePath', () => {
  it('returns the module script path', () => {
    expect(findBundlePath(shell)).toBe('/assets/index-abc.js');
  });
  it('returns undefined when there is no script', () => {
    expect(findBundlePath('<html></html>')).toBeUndefined();
  });
});

describe('isSpaShell', () => {
  it('accepts the app shell', () => {
    expect(isSpaShell(shell)).toBe(true);
  });
  it('rejects a blank page and a 404 page', () => {
    expect(isSpaShell('<html><body></body></html>')).toBe(false);
    expect(isSpaShell('<h1>Not Found</h1>')).toBe(false);
  });
});

describe('supabaseListingsUrl', () => {
  it('builds the published listings read', () => {
    expect(supabaseListingsUrl('https://x.supabase.co/')).toBe(
      'https://x.supabase.co/rest/v1/listings?select=id&limit=1',
    );
  });
});

describe('smokeCheck', () => {
  const env = { supabaseUrl: 'https://x.supabase.co', anonKey: 'k' };
  const restUrl = 'https://x.supabase.co/rest/v1/listings?select=id&limit=1';
  const ok: Record<string, [number, string]> = {
    'https://app.test/': [200, shell],
    'https://app.test/assets/index-abc.js': [200, 'js'],
    'https://app.test/discover': [200, shell],
    [restUrl]: [200, '[]'],
  };
  const fake =
    (routes: Record<string, [number, string]>): typeof fetch =>
    async (input) => {
      const [status, body] = routes[String(input)] ?? [404, 'Not Found'];
      return new Response(body, { status });
    };

  it('passes when everything answers', async () => {
    expect(await smokeCheck('https://app.test', env, fake(ok))).toEqual([]);
  });
  it('fails on a 404 site', async () => {
    const errors = await smokeCheck('https://app.test', env, fake({}));
    expect(errors.length).toBeGreaterThanOrEqual(3);
  });
  it('fails when the bundle is missing', async () => {
    const errors = await smokeCheck(
      'https://app.test',
      env,
      fake({ ...ok, 'https://app.test/assets/index-abc.js': [404, ''] }),
    );
    expect(errors).toEqual(['JS bundle returned 404, expected 200.']);
  });
  it('fails when the Supabase read is rejected', async () => {
    const errors = await smokeCheck(
      'https://app.test',
      env,
      fake({ ...ok, [restUrl]: [401, ''] }),
    );
    expect(errors).toHaveLength(1);
  });
});
