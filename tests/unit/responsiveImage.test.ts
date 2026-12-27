import { describe, expect, it } from 'vitest';
import { getActivityImageSrcSet } from '../../shared/utils/responsiveImage';

describe('getActivityImageSrcSet', () => {
  it('builds a srcset for preset photos', () => {
    expect(getActivityImageSrcSet('/images/activities/yoga-1.webp')).toBe(
      '/images/activities/yoga-1-400w.webp 400w, /images/activities/yoga-1-600w.webp 600w, /images/activities/yoga-1-800w.webp 800w',
    );
  });

  it('keeps a non-root base path', () => {
    expect(
      getActivityImageSrcSet('/app/images/activities/wine-2.webp'),
    ).toContain('/app/images/activities/wine-2-400w.webp 400w');
  });

  it('returns undefined for other URLs', () => {
    expect(
      getActivityImageSrcSet('https://x.supabase.co/storage/a.webp'),
    ).toBeUndefined();
    expect(
      getActivityImageSrcSet('/images/activities/custom-1.webp'),
    ).toBeUndefined();
  });
});
