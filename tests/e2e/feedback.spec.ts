import { test, expect } from './fixtures';
import { FEEDBACK_MIN_OPEN_MS } from '../../shared/utils/feedbackMessage';

// The stub stands in for Cloudflare's script so the test needs no network and gets a token at once.
const TURNSTILE_STUB = `let options;
const issue = () => setTimeout(() => options.callback('e2e-token'), 0);
window.turnstile = {
  render: (_el, opts) => { options = opts; issue(); return 'w1'; },
  reset: issue,
  remove: () => {},
};`;

test.describe('Feedback sheet (#582)', () => {
  test('sends a message from the menu', async ({ page }) => {
    await page.route(
      '**/challenges.cloudflare.com/turnstile/v0/api.js*',
      (route) =>
        route.fulfill({ contentType: 'text/javascript', body: TURNSTILE_STUB }),
    );
    let body: Record<string, unknown> | null = null;
    await page.route('**/api/feedback', async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ status: 204 });
    });

    await page.goto('/discover');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('button', { name: 'Something to tell us?' }).click();

    const sheet = page.getByRole('dialog', { name: 'Something to tell us?' });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('Something to tell us?').fill('Loving the app.');
    await page.waitForTimeout(FEEDBACK_MIN_OPEN_MS + 200);
    await sheet.getByRole('button', { name: 'SEND' }).click();

    await expect(
      page.getByText('Thanks, we read every message.'),
    ).toBeVisible();
    await expect(sheet).toBeHidden();
    expect(body).toMatchObject({
      message: 'Loving the app.',
      honeypot: '',
      openDurationMs: expect.any(Number),
      turnstileToken: 'e2e-token',
      path: '/discover',
      displayMode: 'browser',
      analyticsConsent: false,
    });
  });

  test('keeps the text and shows the right message on 429 and on failure', async ({
    page,
  }) => {
    await page.route(
      '**/challenges.cloudflare.com/turnstile/v0/api.js*',
      (route) =>
        route.fulfill({ contentType: 'text/javascript', body: TURNSTILE_STUB }),
    );
    let status = 429;
    await page.route('**/api/feedback', (route) => route.fulfill({ status }));

    await page.goto('/discover');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('button', { name: 'Something to tell us?' }).click();
    const sheet = page.getByRole('dialog', { name: 'Something to tell us?' });
    await sheet.getByLabel('Something to tell us?').fill('Hello');
    await page.waitForTimeout(FEEDBACK_MIN_OPEN_MS + 200);
    await sheet.getByRole('button', { name: 'SEND' }).click();
    await expect(
      sheet.getByText('Too many messages, try again in a minute.'),
    ).toBeVisible();
    await expect(sheet.getByLabel('Something to tell us?')).toHaveValue(
      'Hello',
    );

    status = 500;
    await expect(sheet.getByRole('button', { name: 'SEND' })).toBeEnabled();
    await sheet.getByRole('button', { name: 'SEND' }).click();
    await expect(sheet.getByText("Couldn't send. Try again.")).toBeVisible();
    await expect(sheet.getByLabel('Something to tell us?')).toHaveValue(
      'Hello',
    );
  });

  test('does not reset the widget from an error callback', async ({ page }) => {
    const errorStub = `window.__resets = 0;
window.turnstile = {
  render: (_el, opts) => { setTimeout(() => opts['error-callback'](), 0); return 'w1'; },
  reset: () => { window.__resets += 1; },
  remove: () => {},
};`;
    await page.route(
      '**/challenges.cloudflare.com/turnstile/v0/api.js*',
      (route) =>
        route.fulfill({ contentType: 'text/javascript', body: errorStub }),
    );

    await page.goto('/discover');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('button', { name: 'Something to tell us?' }).click();
    const sheet = page.getByRole('dialog', { name: 'Something to tell us?' });
    await sheet.getByLabel('Something to tell us?').fill('Hello');
    await page.waitForTimeout(FEEDBACK_MIN_OPEN_MS + 500);
    await expect(sheet.getByRole('button', { name: 'SEND' })).toBeDisabled();
    expect(await page.evaluate(() => (window as any).__resets)).toBe(0);
  });
});
