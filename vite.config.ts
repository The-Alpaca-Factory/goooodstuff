import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { supabasePreconnect } from './vite-plugins/supabasePreconnect';
import { earlyListingsFetch } from './vite-plugins/earlyListingsFetch';
import { inlineCss } from './vite-plugins/inlineCss';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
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
      modulePreload: {
        // The entry imports this chunk, but it is not needed to paint; preloading it competes with the LCP image on slow links.
        resolveDependencies: (_file, deps, { hostType }) =>
          hostType === 'html'
            ? deps.filter((dep) => !/\/supabase-[^/]*\.js$/.test(dep))
            : deps,
      },
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/,
              },
              { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
              { name: 'vendor', test: /node_modules[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
