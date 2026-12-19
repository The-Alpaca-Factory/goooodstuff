import type { Plugin } from 'vite';

export const MANIFEST_FILE = 'manifest.webmanifest';
const BACKGROUND = '#ffffff';

export type ManifestOptions = { base: string; environment?: string };

function icon(base: string, file: string, size: number, purpose?: string) {
  return {
    src: `${base}icons/${file}`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    ...(purpose ? { purpose } : {}),
  };
}

export function shortName(environment: string | undefined) {
  return environment?.trim() === 'production'
    ? 'Goooodstuff'
    : 'Goooodstuff Dev';
}

export function buildManifest({ base, environment }: ManifestOptions) {
  const isProduction = environment?.trim() === 'production';
  const shortcutIcons = [icon(base, 'icon-192.png', 192)];
  const shortcut = (name: string, path: string) => ({
    name,
    url: `${base}${path}`,
    icons: shortcutIcons,
  });
  return {
    id: base,
    name: isProduction ? 'Goooodstuff' : 'Goooodstuff Dev',
    short_name: shortName(environment),
    description:
      'Find and book activities in Bangkok: classes, tours and experiences, with prices in THB.',
    lang: 'en',
    start_url: `${base}discover`,
    scope: base,
    display: 'standalone',
    theme_color: BACKGROUND,
    background_color: BACKGROUND,
    categories: ['lifestyle', 'travel', 'entertainment'],
    icons: [
      icon(base, 'icon-192.png', 192, 'any'),
      icon(base, 'icon-512.png', 512, 'any'),
      icon(base, 'icon-maskable-512.png', 512, 'maskable'),
    ],
    shortcuts: [
      shortcut('Discover', 'discover'),
      shortcut('My Bookings', 'bookings'),
      shortcut('Host Studio', 'host'),
    ],
    screenshots: [
      {
        src: `${base}screenshots/discover.webp`,
        sizes: '780x1688',
        type: 'image/webp',
        form_factor: 'narrow',
        label: 'Discover activities in Bangkok',
      },
      {
        src: `${base}screenshots/listing.webp`,
        sizes: '780x1688',
        type: 'image/webp',
        form_factor: 'narrow',
        label: 'See an activity and book it',
      },
    ],
  };
}

export function webManifest(environment: string | undefined): Plugin {
  let base = '/';
  const body = () =>
    JSON.stringify(buildManifest({ base, environment }), null, 2);
  return {
    name: 'web-manifest',
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use(`${base}${MANIFEST_FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(body());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: MANIFEST_FILE, source: body() });
    },
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: {
            name: 'apple-mobile-web-app-title',
            content: shortName(environment),
          },
        },
        {
          tag: 'link',
          attrs: { rel: 'manifest', href: `${base}${MANIFEST_FILE}` },
        },
        {
          tag: 'link',
          attrs: {
            rel: 'apple-touch-icon',
            href: `${base}icons/apple-touch-icon.png`,
          },
        },
      ];
    },
  };
}
