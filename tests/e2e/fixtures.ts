import { test as base, expect, type BrowserContext } from '@playwright/test';

const ANALYTICS_URL = /\/ingest\/|posthog\.com/;

// Product analytics must never fire from a test run, so every context blocks and records those requests.
export const test = base.extend<{ analyticsGuard: string[] }>({
  analyticsGuard: [
    async ({ browser, serviceWorkers }, use) => {
      const requests: string[] = [];
      const guard = async (context: BrowserContext) => {
        await context.route(ANALYTICS_URL, (route) => {
          requests.push(route.request().url());
          return route.abort();
        });
      };

      const originalNewContext = browser.newContext.bind(browser);
      browser.newContext = async (...args) => {
        // Contexts made by hand get the config's serviceWorkers option too: blocked, except in the 'pwa' project (playwright.config.ts).
        const [options, ...rest] = args;
        const context = await originalNewContext(
          { serviceWorkers, ...options },
          ...rest,
        );
        await guard(context);
        return context;
      };

      await use(requests);
      browser.newContext = originalNewContext;
      expect(requests, 'Analytics requests were made during the test').toEqual(
        [],
      );
    },
    { auto: true },
  ],
});

export { expect };
