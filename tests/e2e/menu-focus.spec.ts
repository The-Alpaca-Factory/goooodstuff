import { test, expect } from './fixtures';

// The unit tests cover the rest; only a browser has a real Tab order.
test('keeps Tab inside the menu and returns focus to Open menu (#674)', async ({
  page,
}) => {
  await page.goto('/discover');
  const openMenu = page.getByRole('button', { name: 'Open menu' });
  await openMenu.focus();
  await page.keyboard.press('Enter');

  const menu = page.getByRole('dialog', { name: 'Navigation menu' });
  const close = menu.getByRole('button', { name: 'Close menu' });
  await expect(close).toBeFocused();

  const first = menu.locator('aside a[href="/discover"]').first();
  const last = menu.getByRole('link', { name: 'My Profile' });
  await page.keyboard.press('Shift+Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(openMenu).toBeFocused();
});
