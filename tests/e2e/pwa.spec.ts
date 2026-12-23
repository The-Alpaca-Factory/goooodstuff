import { execFileSync } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import crypto from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;

const PLAIN_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

// The worker registers after the load event, and clientsClaim() then takes control of the open page.
async function waitForControl(page: Page) {
  await expect
    .poll(
      () =>
        page
          .evaluate(async () => {
            await navigator.serviceWorker.ready;
            return navigator.serviceWorker.controller !== null;
          })
          .catch(() => false),
      { timeout: 30_000 },
    )
    .toBe(true);
}

async function cachedUrls(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) urls.push(`${name} ${req.url}`);
    }
    return urls;
  });
}

test.describe('Service worker (#444)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const userIds: string[] = [];
  let studioId = '';
  let listingId = '';
  let sessionId = '';
  const slug = `pwa-${run}`;
  const email = `e2e-pwa-${run}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  let guestSession: unknown;

  test.beforeAll(async () => {
    const host = await admin.auth.admin.createUser({
      email: `e2e-pwa-host-${run}@goooodstuff.test`,
      password,
      email_confirm: true,
    });
    const guest = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (!host.data.user || !guest.data.user) throw new Error('createUser');
    userIds.push(host.data.user.id, guest.data.user.id);
    await admin
      .from('profiles')
      .update({
        display_name: 'PWA Guest',
        onboarding_completed: true,
        contact_phone_or_line: '081-234-5678',
      })
      .eq('id', guest.data.user.id);
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.data.user.id,
        name: `PWA Studio ${run}`,
        bio: 'E2E studio for the service worker',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio)
      throw new Error(`studio: ${studioError?.message}`);
    studioId = studio.id;
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `PWA Class ${run}`,
        tagline: 'Offline test',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'free_24h',
        promptpay_qr_url: 'https://example.com/promptpay.png',
        promptpay_id: '0812345678',
        promptpay_target_type: 'phone',
        promptpay_target: '0812345678',
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id;
    const start = new Date(Date.now() + 4 * 86_400_000);
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
        capacity: 4,
        status: 'open',
      })
      .select('id')
      .single();
    if (sessionError || !session)
      throw new Error(`session: ${sessionError?.message}`);
    sessionId = session.id;
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data: signedIn } = await anon.auth.signInWithPassword({
      email,
      password,
    });
    guestSession = signedIn.session;
  });

  test.afterAll(async () => {
    if (studioId)
      await admin.from('bookings').delete().eq('studio_id', studioId);
    if (sessionId) await admin.from('sessions').delete().eq('id', sessionId);
    if (listingId) await admin.from('listings').delete().eq('id', listingId);
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  test('opens the shell offline, on a visited and an unvisited route', async ({
    page,
    context,
  }) => {
    await page.goto('/discover');
    await waitForControl(page);

    await context.setOffline(true);
    await page.goto('/discover');
    await expect(page.locator('#root')).not.toBeEmpty();
    await expect(page.locator('script[type="module"]').first()).toBeAttached();

    await page.goto('/listings/never-visited-before');
    await expect(page.locator('#root')).not.toBeEmpty();
    await expect(page.locator('body')).not.toContainText(
      'This site can’t be reached',
    );
    await context.setOffline(false);
  });

  // An installed app answers `/` from the saved shell, so the browser alone must find the language.
  for (const [source, locale] of [
    ['browser language', 'th-TH'],
    ['saved cookie', 'en-US'],
  ]) {
    test(`a Thai reader gets Thai offline from the ${source}`, async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext({ locale });
      if (source === 'saved cookie') {
        await context.addCookies([
          { name: 'goooodstuff_lang', value: 'th', url: baseURL! },
        ]);
      }
      const page = await context.newPage();
      const first = await page.goto('/');
      expect(await first?.text()).toContain('<html lang="th">');
      await waitForControl(page);

      const saved = await page.evaluate(async () => {
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          for (const req of await cache.keys()) {
            if (new URL(req.url).pathname !== '/index.html') continue;
            const res = await cache.match(req);
            return { vary: res!.headers.get('vary'), html: await res!.text() };
          }
        }
        return null;
      });
      expect(saved?.html).toContain('<html lang="en">');
      expect(saved?.vary).toBeNull();
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem('goooodstuff_language')),
        )
        .toContain('"on":true');

      await context.setOffline(true);
      const offline = await page.goto('/');
      expect(await offline?.text()).toContain('<html lang="en">');
      await expect(page.locator('html')).toHaveAttribute('lang', 'th');
      await expect(
        page.getByRole('link', { name: 'เข้าสู่ระบบ', exact: true }),
      ).toBeVisible();
      await context.close();
    });
  }

  test('online, /discover still gets its first cards from the Worker', async ({
    page,
  }) => {
    await page.goto('/discover');
    await waitForControl(page);
    // An earlier spec may have left the Worker's list empty; E2E keeps it for 1 second (DISCOVER_TTL_MS in playwright.config.ts).
    await expect
      .poll(
        async () => {
          const res = await page.goto('/discover');
          const html = (await res?.text()) ?? '';
          return {
            viaWorker: res?.fromServiceWorker(),
            cards: html.includes('id="gs-listings"'),
          };
        },
        { timeout: 20_000 },
      )
      .toEqual({ viaWorker: true, cards: true });
    // A page load through the active worker shows the cards without a client fetch.
    await page.goto('/discover');
    await expect(page.locator('a[href^="/listings/"]').first()).toBeVisible();
  });

  test('caches no private or live request after browsing, signing in and uploading a Slip', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'allow',
    });
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
    const page = await context.newPage();
    await page.goto('/discover');
    await waitForControl(page);
    await page.goto(`/listings/${slug}`);
    await page.evaluate(
      async ({ url, key, email, password }) => {
        await fetch(`${url}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: key, 'content-type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        await fetch(`${url}/rest/v1/listings?select=id`, {
          headers: { apikey: key },
        });
      },
      { url: SUPABASE_URL, key: ANON_KEY, email, password },
    );

    await page.goto(`/listings/${slug}/pay?sessionId=${sessionId}&adults=1`);
    await page
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: 'stub-200000.png',
        mimeType: 'image/png',
        buffer: PLAIN_PNG,
      });
    await page.getByRole('button', { name: 'Send to host anyway' }).click();
    await page.getByRole('button', { name: /SUBMIT TRANSFER SLIP/i }).click();
    await expect(page).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    await expect(
      page.getByRole('heading', { name: "You're going!" }),
    ).toBeVisible({ timeout: 45_000 });

    const entries = await cachedUrls(page);
    expect(entries.length).toBeGreaterThan(0);
    const forbidden =
      /\/api\/|\/ingest\/|\/rest\/v1\/|\/auth\/v1\/|\/object\/sign\/|\/object\/authenticated\/|token=/;
    expect(entries.filter((e) => forbidden.test(e))).toEqual([]);
    // Pages are never stored, only the precached shell file.
    expect(
      entries.filter(
        (e) => !/\/(assets\/|fonts\/|icons\/|index\.html|images\/)/.test(e),
      ),
    ).toEqual([]);
    await context.close();
  });

  test('the off-switch build removes the worker and every cache', async ({
    page,
  }) => {
    const out = mkdtempSync(path.join(tmpdir(), 'sw-kill-'));
    const dist = path.resolve(process.cwd(), 'dist');
    let killWorker: Buffer | null = null;
    // A static server for the build, so the test can swap /sw.js on the same origin like a deploy does.
    const server = http.createServer((req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://x').pathname;
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      try {
        const body =
          file === 'sw.js' && killWorker
            ? killWorker
            : readFileSync(path.join(dist, file));
        res.writeHead(200, {
          'content-type': file.endsWith('.js')
            ? 'text/javascript'
            : file.endsWith('.css')
              ? 'text/css'
              : 'text/html',
          'cache-control': 'no-cache',
        });
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    const { port } = server.address() as AddressInfo;
    try {
      execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], {
        env: { ...process.env, VITE_SW_KILL_SWITCH: 'true' },
        stdio: 'pipe',
      });
      const kill = readFileSync(path.join(out, 'sw.js'));

      await page.goto(`http://127.0.0.1:${port}/`);
      await waitForControl(page);
      expect((await cachedUrls(page)).length).toBeGreaterThan(0);

      // The deploy with VITE_SW_KILL_SWITCH=true serves this file at /sw.js.
      killWorker = kill;
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });

      await expect
        .poll(
          () =>
            page
              .evaluate(async () => ({
                regs: (await navigator.serviceWorker.getRegistrations()).length,
                caches: (await caches.keys()).length,
              }))
              .catch(() => ({ regs: -1, caches: -1 })),
          { timeout: 30_000 },
        )
        .toEqual({ regs: 0, caches: 0 });
    } finally {
      server.close();
      rmSync(out, { recursive: true, force: true });
    }
  });
});
