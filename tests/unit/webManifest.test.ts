import { describe, expect, it } from 'vitest';
import {
  buildManifest,
  shortName,
  webManifest,
} from '../../vite-plugins/webManifest';

describe('buildManifest', () => {
  it('uses root URLs for the base path /', () => {
    const m = buildManifest({ base: '/', environment: 'production' });
    expect(m.id).toBe('/');
    expect(m.start_url).toBe('/discover');
    expect(m.scope).toBe('/');
    expect(m.display).toBe('standalone');
    expect(m.shortcuts.map((s) => s.url)).toEqual([
      '/discover',
      '/bookings',
      '/host',
    ]);
    expect(m.icons.map((i) => i.src)).toEqual([
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/icon-maskable-512.png',
    ]);
    expect(m.icons.map((i) => i.purpose)).toContain('maskable');
  });

  it('puts every URL under the base path /sub/', () => {
    const m = buildManifest({ base: '/sub/', environment: 'production' });
    expect(m.id).toBe('/sub/');
    expect(m.start_url).toBe('/sub/discover');
    expect(m.scope).toBe('/sub/');
    const urls = [
      ...m.shortcuts.map((s) => s.url),
      ...m.shortcuts.flatMap((s) => s.icons.map((i) => i.src)),
      ...m.icons.map((i) => i.src),
      ...m.screenshots.map((s) => s.src),
    ];
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url.startsWith('/sub/')).toBe(true);
  });

  it('names a production build Goooodstuff', () => {
    expect(buildManifest({ base: '/', environment: 'production' }).name).toBe(
      'Goooodstuff',
    );
  });

  it.each(['dev', 'local', '', undefined])(
    'names a %j build Goooodstuff Dev',
    (environment) => {
      expect(buildManifest({ base: '/', environment }).name).toBe(
        'Goooodstuff Dev',
      );
    },
  );

  it('uses the same short name for the manifest and the iOS title', () => {
    expect(shortName('production')).toBe('Goooodstuff');
    expect(shortName('dev')).toBe('Goooodstuff Dev');
    expect(shortName(undefined)).toBe('Goooodstuff Dev');
    expect(buildManifest({ base: '/', environment: 'dev' }).short_name).toBe(
      shortName('dev'),
    );
  });

  it.each([
    ['production', 'Goooodstuff'],
    ['dev', 'Goooodstuff Dev'],
  ])('injects the iOS title for a %s build', (environment, title) => {
    const hook = webManifest(environment).transformIndexHtml as () => {
      tag: string;
      attrs: Record<string, string>;
    }[];
    const tags = hook.call({});
    const meta = tags.find(
      (t) => t.attrs.name === 'apple-mobile-web-app-title',
    );
    expect(meta?.attrs.content).toBe(title);
  });
});
