import { test, expect } from './fixtures';

const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
const VIEWPORT_HEIGHT = 844;
const PUBLIC_ROUTES = ['/', '/onboarding', '/login', '/discover'];

test.use({ hasTouch: true, isMobile: true });

test.describe('Installed app on a phone with a notch', () => {
  test('inputs, selects and text areas are at least 16px on a touch device', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('input').first().waitFor();
    await page.evaluate(() => {
      const select = document.createElement('select');
      const textarea = document.createElement('textarea');
      document.body.append(select, textarea);
    });
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('input, select, textarea')]
        .filter((el) => {
          const type = el.getAttribute('type');
          return !['checkbox', 'radio', 'range', 'file'].includes(type ?? '');
        })
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    );
    expect(sizes.length).toBeGreaterThan(2);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(16);
  });

  for (const route of PUBLIC_ROUTES) {
    test(`no content under the safe areas on ${route}`, async ({
      page,
      context,
    }) => {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const bounds = await page.evaluate(() => {
        const boxes = [
          ...document.querySelectorAll(
            '#root h1, #root button, #root a, #root input',
          ),
        ]
          .map((el) => el.getBoundingClientRect())
          .filter((box) => box.width > 0 && box.height > 0);
        return {
          count: boxes.length,
          top: Math.min(...boxes.map((box) => box.top)),
          bottom: Math.max(...boxes.map((box) => box.bottom)),
        };
      });
      expect(bounds.count).toBeGreaterThan(0);
      expect(bounds.top).toBeGreaterThanOrEqual(INSETS.top);
      expect(bounds.bottom).toBeLessThanOrEqual(
        VIEWPORT_HEIGHT - INSETS.bottom,
      );
      await page.screenshot({
        path: `test-results/safe-area${route.replace(/\//g, '-') || '-home'}.png`,
      });
    });
  }

  test('with zero insets the shell adds no padding', async ({ page }) => {
    await page.goto('/login');
    const padding = await page.evaluate(() => {
      const shell = document.querySelector('#root > div > div') as HTMLElement;
      const style = getComputedStyle(shell);
      return [style.paddingTop, style.paddingBottom];
    });
    expect(padding).toEqual(['0px', '0px']);
  });
});
