import { describe, expect, it } from 'vitest';
import { coverCrop, schedulePhotos } from '../../src/utils/schedulePhotos';
import { PRESET_COVER_PHOTOS } from '../../shared/data/listings';
import type { StudioSchedule } from '../../src/services/studioScheduleService';
import { makeWorkshop } from './fixtures';

const now = new Date('2026-12-15T12:00:00+07:00');
const range = { from: '2027-01-01', to: '2027-01-31' };

const listing = (title: string, dateIso: string, urls: string[]) =>
  makeWorkshop({
    title,
    images: urls.map((url) => ({ url, alt: title })),
    sessions: [
      {
        id: title,
        startsAt: `${dateIso}T03:00:00Z`,
        dateIso,
        startTime: '10:00',
        status: 'open',
        remainingSeats: 3,
      } as never,
    ],
  });

const urls = (...listings: ReturnType<typeof listing>[]) =>
  schedulePhotos({ listings } as StudioSchedule, range, now).map(
    ({ url }) => url,
  );

describe('schedulePhotos (#863)', () => {
  it('follows the first Session of each Listing and gives each photo once', () => {
    expect(
      urls(
        listing('late', '2027-01-20', ['c', 'a']),
        listing('early', '2027-01-02', ['a', 'b']),
      ),
    ).toEqual(['a', 'b', 'c']);
  });

  it('leaves out a Listing with no Session on these dates', () => {
    expect(urls(listing('other', '2027-02-02', ['a']))).toEqual([]);
  });

  it('leaves out every preset cover photo, also under a base path', () => {
    const presets = PRESET_COVER_PHOTOS.map(({ url }) => url);
    expect(
      urls(
        listing('preset', '2027-01-02', [
          ...presets,
          `/app${presets[0]}`,
          'https://x.supabase.co/storage/v1/object/public/listing-images/images/activities/a.webp',
        ]),
      ),
    ).toEqual([
      'https://x.supabase.co/storage/v1/object/public/listing-images/images/activities/a.webp',
    ]);
  });
});

describe('coverCrop (#863)', () => {
  it.each([
    ['landscape', { width: 1200, height: 900 }],
    ['portrait', { width: 900, height: 1600 }],
    ['tiny', { width: 10, height: 10 }],
  ])('takes the middle of a %s photo without stretching', (_name, photo) => {
    for (const space of [
      { width: 1080, height: 640 },
      { width: 1080, height: 1920 },
    ]) {
      const crop = coverCrop(photo, space);
      expect(crop.width / crop.height).toBeCloseTo(space.width / space.height);
      expect(crop.x).toBeGreaterThanOrEqual(0);
      expect(crop.y).toBeGreaterThanOrEqual(0);
      expect(crop.x * 2 + crop.width).toBeCloseTo(photo.width);
      expect(crop.y * 2 + crop.height).toBeCloseTo(photo.height);
    }
  });
});
