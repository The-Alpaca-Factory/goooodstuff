import { describe, expect, it } from 'vitest';
import {
  findBundlePath,
  iconUrls,
  retryUntilHealthy,
  revalidatesEveryVisit,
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

describe('iconUrls', () => {
  it('resolves the icon paths against the site', () => {
    expect(
      iconUrls({ icons: [{ src: '/icons/a.png' }, {}] }, 'https://app.test'),
    ).toEqual(['https://app.test/icons/a.png']);
  });
  it('returns nothing without icons', () => {
    expect(iconUrls({}, 'https://app.test')).toEqual([]);
    expect(iconUrls(null, 'https://app.test')).toEqual([]);
  });
});

describe('revalidatesEveryVisit', () => {
  it('accepts no-cache, no-store and max-age=0', () => {
    expect(revalidatesEveryVisit('no-cache')).toBe(true);
    expect(revalidatesEveryVisit('no-store')).toBe(true);
    expect(revalidatesEveryVisit('public, max-age=0, must-revalidate')).toBe(
      true,
    );
  });
  it('rejects a long cache and a missing header', () => {
    expect(revalidatesEveryVisit('public, max-age=31536000, immutable')).toBe(
      false,
    );
    expect(revalidatesEveryVisit(null)).toBe(false);
  });
});

describe('smokeCheck', () => {
  const env = { supabaseUrl: 'https://x.supabase.co', anonKey: 'k' };
  const restUrl = 'https://x.supabase.co/rest/v1/listings?select=id&limit=1';
  const manifest = JSON.stringify({
    icons: [{ src: '/icons/icon-192.png' }, { src: '/icons/icon-512.png' }],
  });
  type Route = [number, string, Record<string, string>?];
  const ok: Record<string, Route> = {
    'https://app.test/': [200, shell, { 'content-type': 'text/html' }],
    'https://app.test/assets/index-abc.js': [200, 'js'],
    'https://app.test/discover': [200, shell],
    'https://app.test/assets/smoke-check-missing.js': [
      404,
      'Not found',
      { 'cache-control': 'no-store' },
    ],
    'https://app.test/manifest.webmanifest': [
      200,
      manifest,
      { 'content-type': 'application/manifest+json' },
    ],
    'https://app.test/icons/icon-192.png': [
      200,
      'png',
      { 'content-type': 'image/png' },
    ],
    'https://app.test/icons/icon-512.png': [
      200,
      'png',
      { 'content-type': 'image/png' },
    ],
    'https://app.test/sw.js': [
      200,
      'self.addEventListener("fetch",()=>{})',
      {
        'content-type': 'text/javascript; charset=utf-8',
        'cache-control': 'no-cache',
      },
    ],
    [restUrl]: [200, '[]'],
  };
  const fake =
    (routes: Record<string, Route>): typeof fetch =>
    async (input) => {
      const [status, body, headers] = routes[String(input)] ?? [
        404,
        'Not Found',
      ];
      return new Response(body, { status, headers });
    };
  const run = (routes: Record<string, Route>) =>
    smokeCheck('https://app.test', env, fake(routes));

  it('passes when everything answers', async () => {
    expect(await run(ok)).toEqual([]);
  });
  it('fails on a 404 site', async () => {
    const errors = await smokeCheck('https://app.test', env, fake({}));
    expect(errors.length).toBeGreaterThanOrEqual(3);
  });
  it('fails when the bundle is missing', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/assets/index-abc.js': [404, ''],
    });
    expect(errors).toEqual(['JS bundle returned 404, expected 200.']);
  });
  it('fails when a missing asset returns the app HTML', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/assets/smoke-check-missing.js': [200, shell],
    });
    expect(errors).toEqual(['A missing asset returned 200, expected 404.']);
  });
  it('fails when the 404 of a missing asset can be cached', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/assets/smoke-check-missing.js': [
        404,
        '',
        { 'cache-control': 'public, max-age=31536000, immutable' },
      ],
    });
    expect(errors).toEqual([
      'A missing asset has Cache-Control "public, max-age=31536000, immutable", expected no-store.',
    ]);
  });
  it('fails when the Supabase read is rejected', async () => {
    const errors = await run({ ...ok, [restUrl]: [401, ''] });
    expect(errors).toHaveLength(1);
  });
  it('fails when the manifest is missing', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/manifest.webmanifest': [404, 'Not Found'],
    });
    expect(errors).toEqual([
      '/manifest.webmanifest returned 404, expected 200.',
    ]);
  });
  it('fails when the manifest is the app HTML', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/manifest.webmanifest': [
        200,
        shell,
        { 'content-type': 'text/html' },
      ],
    });
    expect(errors).toEqual([
      '/manifest.webmanifest did not return a JSON manifest.',
    ]);
  });
  it('fails when an icon is missing or not an image', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/icons/icon-192.png': [404, 'Not Found'],
      'https://app.test/icons/icon-512.png': [
        200,
        shell,
        { 'content-type': 'text/html' },
      ],
    });
    expect(errors).toEqual([
      'Icon https://app.test/icons/icon-192.png returned 404, expected 200.',
      'Icon https://app.test/icons/icon-512.png has content type text/html, expected an image.',
    ]);
  });
  it('fails when the worker file is missing', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/sw.js': [404, 'Not Found'],
    });
    expect(errors).toEqual(['/sw.js returned 404, expected 200.']);
  });
  it('fails when the worker file is the app HTML', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/sw.js': [200, shell, { 'content-type': 'text/html' }],
    });
    expect(errors).toEqual([
      '/sw.js returned the app HTML, not the worker file.',
    ]);
  });
  it('fails when the worker file has a wrong cache header', async () => {
    const errors = await run({
      ...ok,
      'https://app.test/sw.js': [
        200,
        'js',
        {
          'content-type': 'text/javascript',
          'cache-control': 'public, max-age=31536000, immutable',
        },
      ],
    });
    expect(errors).toEqual([
      '/sw.js has Cache-Control "public, max-age=31536000, immutable", expected no-cache.',
    ]);
  });
});

describe('retryUntilHealthy', () => {
  const app = (bundle: string) =>
    `<div id="root"></div><script type="module" src="/assets/${bundle}"></script>`;
  function clock() {
    let time = 0;
    return {
      now: () => time,
      sleep: async (ms: number) => {
        time += ms;
      },
      log: () => {},
      elapsed: () => time,
    };
  }

  it('passes when the failure goes away, and reads the page again each time', async () => {
    const time = clock();
    const homes = [app('index-new.js'), app('index-new2.js')];
    const asked: string[] = [];
    const errors = await retryUntilHealthy(async () => {
      const all = await smokeCheck('https://app.test', {}, async (input) => {
        const url = String(input);
        if (url === 'https://app.test/') return new Response(homes.shift());
        if (url.includes('/assets/index-')) asked.push(url);
        return new Response('', {
          status: url.endsWith('index-new2.js') ? 200 : 404,
        });
      });
      return all.filter((error) => error.startsWith('JS bundle'));
    }, time);
    expect(errors).toEqual([]);
    expect(asked).toEqual([
      'https://app.test/assets/index-new.js',
      'https://app.test/assets/index-new2.js',
    ]);
    expect(time.elapsed()).toBe(5_000);
  });

  it('fails with the last errors when the failure stays for a minute', async () => {
    const time = clock();
    let tries = 0;
    const errors = await retryUntilHealthy(async () => {
      tries += 1;
      return ['JS bundle returned 404, expected 200.'];
    }, time);
    expect(errors).toEqual(['JS bundle returned 404, expected 200.']);
    expect(tries).toBe(13);
    expect(time.elapsed()).toBe(60_000);
  });
});
