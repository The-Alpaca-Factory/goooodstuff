import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { supabasePreconnect } from './vite-plugins/supabasePreconnect';
import { earlyListingsFetch } from './vite-plugins/earlyListingsFetch';
import { VitePWA } from 'vite-plugin-pwa';
import { inlineCss } from './vite-plugins/inlineCss';
import { webManifest } from './vite-plugins/webManifest';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  if (mode !== 'test' && !process.env.VITEST) {
    const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].filter(
      (name) => !env[name],
    );
    if (missing.length > 0) {
      throw new Error(
        `Missing ${missing.join(' and ')}. Run \`supabase start\`, then copy API_URL and ANON_KEY from \`supabase status -o env\` into .env.local as VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example).`,
      );
    }
  }
  const rawBase = env.VITE_BASE_PATH || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      supabasePreconnect(env.VITE_SUPABASE_URL),
      earlyListingsFetch(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY),
      inlineCss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'sw',
        filename: 'sw.ts',
        // #442 owns the manifest; src/pwa/serviceWorker.ts is the only registration.
        manifest: false,
        injectRegister: false,
        // VITE_SW_KILL_SWITCH=true builds a worker that removes itself and its caches (ADR 0015).
        selfDestroying: env.VITE_SW_KILL_SWITCH === 'true',
        injectManifest: {
          rollupFormat: 'iife',
          globPatterns: ['**/*.{js,css,html,woff2,svg,png,ico}'],
          // Preset photos are 3 MB (runtime cache instead); PostHog loads only after consent, so it is useless offline.
          // The story fonts are for the Schedule Image editor only.
          globIgnores: [
            'images/**',
            'fonts/story/**',
            'sw.js',
            'assets/posthog-*.js',
          ],
        },
      }),
      webManifest(env.VITE_POSTHOG_ENV),
    ],
    resolve: {
      alias: {
        '@supabase/realtime-js': fileURLToPath(
          new URL('./src/lib/realtimeStub.ts', import.meta.url),
        ),
      },
    },
    // `wrangler dev` serves the Worker routes on 8787
    server: { proxy: { '/api': 'http://localhost:8787' } },
    build: {
      // The deploy workflows set this to upload the maps to error tracking, then delete them before deploy.
      sourcemap: process.env.UPLOAD_SOURCE_MAPS === 'true' ? 'hidden' : false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/,
              },
              { name: 'preload-helper', test: /vite[\\/]preload-helper/ },
              { name: 'supabase-js', test: /node_modules[\\/]@supabase[\\/]/ },
              // Own chunk so the shared vendor chunk stays PostHog-free and PostHog loads only after consent
              { name: 'posthog', test: /node_modules[\\/]posthog-js[\\/]/ },
              // Own chunk so Discover does not load the form library
              {
                name: 'tanstack-form',
                test: /node_modules[\\/]@tanstack[\\/](react-form|form-core|react-store|store|pacer-lite|devtools-event-client)[\\/]/,
              },
              // Own chunk so the QR decoder loads only when an uploaded image is read
              { name: 'jsqr', test: /node_modules[\\/]jsqr[\\/]/ },
              { name: 'vendor', test: /node_modules[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
