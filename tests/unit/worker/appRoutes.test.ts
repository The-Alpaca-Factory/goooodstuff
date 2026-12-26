import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_ROUTES, isAppRoute } from '../../../worker/appRoutes';

describe('APP_ROUTES', () => {
  const app = readFileSync('src/App.tsx', 'utf8');

  it('holds the same paths as the router', () => {
    const paths = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map(
      (m) => m[1],
    );
    // Every <Route> is read, so one written another way cannot be missed
    expect(paths).toHaveLength(app.match(/<Route\b/g)!.length);
    expect(new Set(APP_ROUTES)).toEqual(
      new Set(paths.filter((p) => p !== '*')),
    );
  });

  it('holds every route in the README table', () => {
    const readme = readFileSync('README.md', 'utf8');
    const rows = [...readme.matchAll(/^\| `(\/[^`]*)`\s+\|/gm)].map(
      (m) => m[1],
    );
    expect(rows.length).toBeGreaterThan(15);
    for (const route of rows) {
      expect(isAppRoute(route.replace(/:\w+/g, 'x')), route).toBe(true);
    }
  });

  it('matches as the router does', () => {
    for (const path of [
      '/',
      '/Discover/',
      '/bookings//',
      '/listings/a%20b/book',
      '/host/new',
    ]) {
      expect(isAppRoute(path), path).toBe(true);
    }
    for (const path of [
      '/nope',
      '/listings',
      '/listings/a/nope',
      '/booking/1',
      '/host/a',
      '/discover/a',
      '/sitemap.xml',
    ]) {
      expect(isAppRoute(path), path).toBe(false);
    }
  });
});
