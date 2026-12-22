import { test, expect } from './fixtures';

// The 'pwa' project runs this with service workers on, against the built app. Offline shell, update and cache rules live in pwa.spec.ts and pwa-update.spec.ts, and the offline Ticket in pwa-offline-ticket.spec.ts.
test.describe('PWA on the built app (#455)', () => {
  test('the manifest and every icon load, and the worker activates', async ({
    page,
    request,
  }) => {
    await page.goto('/discover');

    const href = await page
      .locator('link[rel="manifest"]')
      .getAttribute('href');
    expect(href).toBe('/manifest.webmanifest');

    const response = await request.get(href!);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('json');
    const manifest = await response.json();
    expect(manifest).toMatchObject({
      display: 'standalone',
      start_url: '/discover',
      scope: '/',
    });
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    expect(
      manifest.icons.some(
        (i: { purpose?: string }) => i.purpose === 'maskable',
      ),
    ).toBe(true);

    for (const icon of [...manifest.icons, ...manifest.shortcuts[0].icons]) {
      const res = await request.get(icon.src);
      expect(res.status(), icon.src).toBe(200);
      expect(res.headers()['content-type'], icon.src).toMatch(/^image\//);
    }

    await expect
      .poll(
        () =>
          page
            .evaluate(async () => {
              const reg = await navigator.serviceWorker.ready;
              return {
                state: reg.active?.state,
                scope: new URL(reg.scope).pathname,
                controlled: navigator.serviceWorker.controller !== null,
              };
            })
            .catch(() => null),
        { timeout: 30_000 },
      )
      .toEqual({ state: 'activated', scope: '/', controlled: true });
  });

  test('the worker file is never cached by the browser', async ({
    request,
  }) => {
    const response = await request.get('/sw.js');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('javascript');
    expect(response.headers()['cache-control']).toContain('no-cache');
  });

  test('a missing script is a 404 that no browser keeps, and a client route is the app (#613)', async ({
    page,
    request,
  }) => {
    const missing = await request.get('/assets/index-missing.js');
    expect(missing.status()).toBe(404);
    expect(missing.headers()['cache-control']).toBe('no-store');

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
    const script = await page
      .locator('script[type="module"][src]')
      .first()
      .getAttribute('src');
    const real = await request.get(script!);
    expect(real.status()).toBe(200);
    expect(real.headers()['cache-control']).toContain('immutable');
  });
});
