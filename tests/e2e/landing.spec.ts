import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

const GUSTAV = 'Just a moment…';
const bar = (page: Page) => page.locator('[data-signup-bar]');

// Records whether Gustav was ever on screen, however briefly
async function watchGustav(page: Page) {
  await page.addInitScript((text) => {
    new MutationObserver(() => {
      if (document.body?.textContent?.includes(text)) {
        sessionStorage.setItem('e2e_saw_gustav', '1');
      }
    }).observe(document, { childList: true, subtree: true });
  }, GUSTAV);
}

const sawGustav = (page: Page) =>
  page.evaluate(() => sessionStorage.getItem('e2e_saw_gustav') === '1');

test.describe('Landing on Discover (#515)', () => {
  test('a Visitor sees Gustav once, then Discover, and Back skips the root', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText(GUSTAV)).toBeVisible();
    const shown = Date.now();
    await expect(page).toHaveURL(/\/discover$/);
    expect(Date.now() - shown).toBeGreaterThan(600);
    await expect(bar(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL('about:blank');

    await watchGustav(page);
    await page.goto('/');
    await expect(page).toHaveURL(/\/discover$/);
    expect(await sawGustav(page)).toBe(false);
  });

  test('Discover and a Listing link never show Gustav', async ({ page }) => {
    await watchGustav(page);
    await page.goto('/discover');
    await expect(bar(page)).toBeVisible();
    await page.goto('/listings/no-such-listing');
    await page.waitForLoadState('networkidle');
    expect(await sawGustav(page)).toBe(false);
  });

  test('Sign up and Log in open their screens, and leaving them returns to Discover', async ({
    page,
  }) => {
    await watchGustav(page);
    await page.goto('/discover');
    for (const [link, path] of [
      ['Sign up', '/onboarding'],
      ['Log in', '/login'],
    ]) {
      const open = () =>
        bar(page).getByRole('link', { name: link, exact: true }).click();
      await open();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await page.getByRole('button', { name: 'Back to Discover' }).click();
      await expect(page).toHaveURL(/\/discover$/);
      await open();
      await page.goBack();
      await expect(page).toHaveURL(/\/discover$/);
    }
    expect(await sawGustav(page)).toBe(false);
  });

  test('a closed bar stays closed after a reload, and the menu keeps sign-in', async ({
    page,
  }) => {
    await page.goto('/discover');
    await bar(page).getByRole('button', { name: 'Close' }).click();
    await expect(bar(page)).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Navigation menu' });
    await expect(menu.getByRole('link', { name: 'Log in' })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Sign up' })).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
  });

  for (const locale of ['en-US', 'th-TH']) {
    test(`the bar fits at 390 px and the list scrolls above it (${locale})`, async ({
      browser,
    }) => {
      const context = await browser.newContext({
        locale,
        viewport: { width: 390, height: 844 },
      });
      const page = await context.newPage();
      await page.goto('/discover');
      await expect(bar(page)).toBeVisible();
      const main = page.locator('main');
      await main.evaluate((el) => (el.scrollTop = el.scrollHeight));
      const layout = await page.evaluate(() => {
        const list = document.querySelector('main')!;
        return {
          listBottom: list.getBoundingClientRect().bottom,
          barTop: document
            .querySelector('[data-signup-bar]')!
            .getBoundingClientRect().top,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(layout.listBottom).toBeLessThanOrEqual(layout.barTop);
      expect(layout.overflow).toBe(0);
      await context.close();
    });
  }

  test('Gustav stands still with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.locator('.animate-cat-run')).toHaveCSS(
      'animation-name',
      'none',
    );
  });

  test('blocked browser storage still reaches Discover', async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(window, name, {
          get() {
            throw new DOMException('blocked', 'SecurityError');
          },
        });
      }
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/');
    await expect(page.getByText(GUSTAV)).toBeVisible();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(bar(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a rejected saved session ends on Discover with the bar', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('e2e_seeded')) return;
      sessionStorage.setItem('e2e_seeded', '1');
      const exp = Math.floor(Date.now() / 1000) + 3600;
      const encode = (value: object) => btoa(JSON.stringify(value));
      const user = { id: '00000000-0000-4000-8000-000000000515' };
      // Made up: the server has no such User, so it rejects the token
      for (const name of ['127', 'localhost']) {
        localStorage.setItem(
          `sb-${name}-auth-token`,
          JSON.stringify({
            access_token: `${encode({ alg: 'HS256' })}.${encode({ sub: user.id, exp })}.x`,
            refresh_token: 'e2e',
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: exp,
            user,
          }),
        );
      }
    });
    await page.goto('/');
    await expect(page).toHaveURL(/\/discover$/);
    await expect(bar(page)).toBeVisible();
  });
});
