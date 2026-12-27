import { defineConfig } from '@playwright/test';

const E2E_PORT = Number(process.env.E2E_PORT) || 4179;
const BASE_URL = `http://127.0.0.1:${E2E_PORT}`;
// CI sets E2E_TARGET=worker to test the built app through the Worker; local runs use the Vite dev server.
const USE_WORKER = process.env.E2E_TARGET === 'worker';

// Specs that need the service worker: they run in the 'pwa' project.
const PWA_SPECS = /(pwa|push)[^/]*\.spec\.ts$/;

// wrangler.jsonc lists the secrets the Worker reads, and the VAPID keys are not in it (push is optional), so .dev.vars cannot turn push on. The push test passes a throwaway pair with --var instead.
const { E2E_VAPID_PUBLIC_KEY, E2E_VAPID_PRIVATE_KEY } = process.env;
const VAPID_VARS =
  E2E_VAPID_PUBLIC_KEY && E2E_VAPID_PRIVATE_KEY
    ? ` --var VAPID_PUBLIC_KEY:${E2E_VAPID_PUBLIC_KEY} VAPID_PRIVATE_KEY:${E2E_VAPID_PRIVATE_KEY} VAPID_SUBJECT:mailto:e2e@goooodstuff.test`
    : '';

// An earlier spec can leave the Worker's Discover list empty, so E2E keeps it for 1 second, not 60.
const DISCOVER_TTL_VAR = ' --var DISCOVER_TTL_MS:1000';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  // Spec files share one database and one Worker, so a spec must not publish data that breaks another.
  workers: process.env.CI ? 2 : 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never' }]]
    : [['list']],
  use: {
    baseURL: BASE_URL,
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'app', testIgnore: PWA_SPECS },
    // Only this project runs with service workers on, and only against the built app (the Vite dev server registers none).
    ...(USE_WORKER
      ? [
          {
            name: 'pwa',
            testMatch: PWA_SPECS,
            use: { serviceWorkers: 'allow' as const },
          },
        ]
      : []),
  ],
  webServer: {
    command: USE_WORKER
      ? // --local turns off remote bindings: E2E needs no Cloudflare login and cannot reach Workers AI.
        `npx wrangler dev --local --ip 127.0.0.1 --port ${E2E_PORT}${DISCOVER_TTL_VAR}${VAPID_VARS}`
      : `npx vite --host 127.0.0.1 --port ${E2E_PORT} --strictPort --bypass-lock`,
    url: BASE_URL,
    // An empty key keeps analytics off, even if a developer has a key in .env.local.
    env: { VITE_POSTHOG_KEY: '' },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
