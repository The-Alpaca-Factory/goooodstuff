import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const rawBase = env.VITE_BASE_PATH || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  // GitHub Pages subpath builds and Vercel expect static output in dist/.
  const useCloudflarePlugin = base === '/' && !env.VERCEL;

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      ...(useCloudflarePlugin ? [cloudflare()] : []),
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react',
                test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/,
              },
              { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
              // qrcode.react stays out so it loads only with the lazy ticket page
              {
                name: 'vendor',
                test: /^(?!.*qrcode\.react).*node_modules[\\/]/,
              },
            ],
          },
        },
      },
    },
  };
});
