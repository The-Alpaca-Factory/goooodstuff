import { execFileSync } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import crypto from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
const APP_KEY = 'goooodstuff_poc_v1';
const RELEASE_B = 'bbbbbbb1234567';

test.skip(
  process.env.E2E_TARGET !== 'worker',
  'The service worker needs the built app (E2E_TARGET=worker)',
);
test.use({ serviceWorkers: 'allow' });

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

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

// Asks the browser for a new worker, like the hourly check does.
async function checkForUpdate(page: Page) {
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    await reg?.update();
  });
}

async function waitForWaitingWorker(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          return reg?.waiting != null;
        }),
      { timeout: 30_000 },
    )
    .toBe(true);
}

test.describe('Service worker update (#445)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const email = `e2e-update-${run}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  let userId = '';
  let guestSession: unknown;
  let outB = '';
  let current: 'A' | 'B' = 'A';
  let server: http.Server;
  let origin = '';

  test.beforeAll(async () => {
    const dist = path.resolve(process.cwd(), 'dist');
    if (!existsSync(dist)) throw new Error('Run `bun run build` first');
    outB = mkdtempSync(path.join(tmpdir(), 'sw-update-b-'));
    execFileSync('npx', ['vite', 'build', '--outDir', outB, '--emptyOutDir'], {
      env: { ...process.env, VITE_POSTHOG_RELEASE: RELEASE_B },
      stdio: 'pipe',
    });
    // A static server that swaps the whole build, like a deploy does on one origin.
    server = http.createServer((req, res) => {
      const root = current === 'A' ? dist : outB;
      const pathname = new URL(req.url ?? '/', 'http://x').pathname;
      let file = pathname === '/' ? 'index.html' : pathname.slice(1);
      if (!existsSync(path.join(root, file))) file = 'index.html';
      const body = readFileSync(path.join(root, file));
      res.writeHead(200, {
        'content-type': file.endsWith('.js')
          ? 'text/javascript'
          : file.endsWith('.css')
            ? 'text/css'
            : file.endsWith('.json')
              ? 'application/json'
              : file.endsWith('.html')
                ? 'text/html'
                : 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      res.end(body);
    });
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', resolve),
    );
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const created = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (!created.data.user) throw new Error('createUser');
    userId = created.data.user.id;
    await admin
      .from('profiles')
      .update({ display_name: 'Update Guest', onboarding_completed: true })
      .eq('id', userId);
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data } = await anon.auth.signInWithPassword({ email, password });
    guestSession = data.session;
  });

  test.afterAll(async () => {
    server?.close();
    if (outB) rmSync(outB, { recursive: true, force: true });
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  test.beforeEach(() => {
    current = 'A';
  });

  async function openSignedIn(page: Page, route: string) {
    await page.context().addInitScript(
      ({ key, serialized }) => {
        if (!window.localStorage.getItem(key))
          window.localStorage.setItem(key, serialized);
      },
      { key: STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
    await page.goto(`${origin}${route}`);
    await waitForControl(page);
  }

  test('shows the message, then Update reloads once onto build B on the same route', async ({
    page,
  }) => {
    await openSignedIn(page, '/profile');
    await expect(page.getByTestId('release-id')).toHaveText('dev', {
      timeout: 30_000,
    });
    const saved = JSON.stringify({ savedSlugs: ['kept-listing'] });
    await page.evaluate(
      ([k, v]) => localStorage.setItem(k, v),
      [APP_KEY, saved],
    );

    current = 'B';
    await checkForUpdate(page);

    const banner = page.getByText('New version available');
    await expect(banner).toBeVisible();
    await expect(page.getByRole('status').filter({ has: banner })).toHaveCount(
      1,
    );

    let loads = 0;
    page.on('load', () => loads++);
    await page.getByRole('button', { name: 'Update' }).click();

    await expect(page.getByTestId('release-id')).toHaveText('bbbbbbb', {
      timeout: 30_000,
    });
    await expect(page).toHaveURL(`${origin}/profile`);
    await expect(page.getByText('New version available')).toBeHidden();
    await expect(page.getByRole('button', { name: /Sign out/ })).toBeVisible();
    // Give a loop time to show itself
    await page.waitForTimeout(2000);
    expect(loads).toBe(1);
    const after = await page.evaluate((k) => localStorage.getItem(k), APP_KEY);
    expect(JSON.parse(after ?? '{}').savedSlugs).toEqual(['kept-listing']);
  });

  test('stays silent during Checkout and shows the message afterwards', async ({
    page,
  }) => {
    let loads = 0;
    await openSignedIn(page, '/listings/some-class/pay?adults=1');
    page.on('load', () => loads++);

    current = 'B';
    await checkForUpdate(page);
    await waitForWaitingWorker(page);

    await page.waitForTimeout(1500);
    await expect(page.getByText('New version available')).toBeHidden();
    expect(loads).toBe(0);

    // Leave Checkout without a page load, as a link inside the app does
    await page.evaluate(() => {
      window.history.pushState({}, '', '/profile');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByText('New version available')).toBeVisible();
    expect(loads).toBe(0);
  });

  test('Close hides the message', async ({ page }) => {
    await openSignedIn(page, '/profile');
    current = 'B';
    await checkForUpdate(page);
    await expect(page.getByText('New version available')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('New version available')).toBeHidden();
  });
});
