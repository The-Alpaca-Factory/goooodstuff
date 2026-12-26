import { describe, expect, it } from 'vitest';
import { isListingPhoto, isNavigationExcluded } from '../../../sw/rules';

const ORIGIN = 'https://app.example';

describe('isListingPhoto', () => {
  it('matches public Storage objects and bundled preset photos', () => {
    expect(
      isListingPhoto(
        new URL(
          'https://x.supabase.co/storage/v1/object/public/listing-photos/a.jpg',
        ),
        ORIGIN,
      ),
    ).toBe(true);
    expect(
      isListingPhoto(
        new URL(`${ORIGIN}/images/activities/yoga-1-400w.webp`),
        ORIGIN,
      ),
    ).toBe(true);
  });

  it('never matches signed URLs, REST, Auth, or other origins', () => {
    for (const u of [
      'https://x.supabase.co/storage/v1/object/sign/transfer-slips/a.png?token=t',
      'https://x.supabase.co/rest/v1/listings?select=*',
      'https://x.supabase.co/auth/v1/user',
      'https://cdn.example/images/activities/yoga-1.webp',
      `${ORIGIN}/api/bookings`,
    ]) {
      expect(isListingPhoto(new URL(u), ORIGIN), u).toBe(false);
    }
  });
});

describe('isNavigationExcluded', () => {
  it('leaves the Worker routes and the worker file to the network', () => {
    expect(isNavigationExcluded('/api/notify', '/')).toBe(true);
    expect(isNavigationExcluded('/ingest/e', '/')).toBe(true);
    expect(isNavigationExcluded('/sw.js', '/')).toBe(true);
    expect(isNavigationExcluded('/sitemap.xml', '/')).toBe(true);
    expect(isNavigationExcluded('/robots.txt', '/')).toBe(true);
  });

  it('serves pages through the shell fallback', () => {
    expect(isNavigationExcluded('/discover', '/')).toBe(false);
    expect(isNavigationExcluded('/listings/yoga', '/')).toBe(false);
  });

  it('follows the base path', () => {
    expect(isNavigationExcluded('/app/api/x', '/app/')).toBe(true);
    expect(isNavigationExcluded('/app/discover', '/app/')).toBe(false);
  });
});
