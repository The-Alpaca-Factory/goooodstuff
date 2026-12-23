import path from 'node:path';
import dotenv from 'dotenv';
import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;

const USER = {
  id: '00000000-0000-4000-8000-000000000659',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e-profile@goooodstuff.test',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};

// A made-up session: every Supabase request is answered here, so the database is never touched
async function signIn(page: Page, profileRead: (route: Route) => unknown) {
  await page.route(`${SUPABASE_URL}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/auth/v1/user') return route.fulfill({ json: USER });
    if (pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (pathname === '/rest/v1/profiles') return profileRead(route);
    return route.fulfill({ json: [] });
  });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const b64 = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const session = {
    access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: USER.id, exp })}.x`,
    refresh_token: 'e2e',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: USER,
  };
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('e2e_seeded')) return;
      sessionStorage.setItem('e2e_seeded', '1');
      localStorage.setItem(key, value);
    },
    [STORAGE_KEY, JSON.stringify(session)],
  );
}

const failRead = (route: Route) =>
  route.fulfill({ status: 500, json: { message: 'e2e failure' } });

async function openProfileFromMenu(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page
    .getByRole('dialog', { name: 'Navigation menu' })
    .getByRole('link', { name: 'My Profile' })
    .click();
  await expect(page).toHaveURL(/\/profile$/);
  // The page is lazy: wait for it, or the next step acts on the page before it
  await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
}

async function signOutAndExpectWelcome(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect
    .poll(() => page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY))
    .toBeNull();
}

test.describe('My Profile and Sign out (#659)', () => {
  test('signed out, the menu shows Sign In then My Profile, marked active', async ({
    page,
  }) => {
    await page.goto('/discover');
    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Navigation menu' });
    await expect(
      menu.getByRole('link', {
        name: /^(Sign In \/ Create Account|My Profile)$/,
      }),
    ).toHaveText(['Sign In / Create Account', 'My Profile']);
    await menu.getByRole('button', { name: 'Close menu' }).click();

    await openProfileFromMenu(page);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(menu.getByRole('link', { name: 'My Profile' })).toHaveClass(
      /bg-ink/,
    );
    await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  });

  test('a User can sign out when the profile read fails', async ({ page }) => {
    await signIn(page, failRead);
    await page.goto('/profile');
    await expect(
      page.getByText('We could not load your profile.'),
    ).toBeVisible();
    await signOutAndExpectWelcome(page);
  });

  test('a User can sign out while the profile is still loading', async ({
    page,
  }) => {
    await signIn(page, () => new Promise(() => {}));
    await page.goto('/profile');
    await expect(page.getByText('Loading your profile…')).toBeVisible();
    await signOutAndExpectWelcome(page);
  });

  test('a User can sign out on the offline screen', async ({
    page,
    context,
  }) => {
    await signIn(page, failRead);
    // Welcome loads first: with no service worker, its code cannot be fetched once offline
    await page.goto('/');
    await expect(page).toHaveURL(/\/discover$/);
    await openProfileFromMenu(page);
    await context.setOffline(true);
    await expect(page.getByTestId('offline-screen')).toBeVisible();
    await signOutAndExpectWelcome(page);
  });
});
