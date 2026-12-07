import { defineConfig } from 'cf/config';

export default defineConfig(({ mode }) => ({
  worker: {
    name: mode === 'dev' ? 'goooodstuff-dev' : 'goooodstuff',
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
}));
