import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'goooodstuff',
    compatibilityDate: '2026-12-07',
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    assets: {
      notFoundHandling: 'single-page-application',
    },
  },
});
