import type { StudioSchedule } from '../services/studioScheduleService';
import type { ListingImage } from '../../shared/types';
import { upcomingSessions, type ScheduleRange } from './scheduleText';

// Several Studios can have the same preset cover photo, so it is not a photo of this one
const PRESET_PATH = /^\/([^/]+\/)*images\/activities\//;

// The Host's own photos of the Listings on these dates, in the order of their first Session
export function schedulePhotos(
  schedule: StudioSchedule,
  range: ScheduleRange,
  now: Date,
): ListingImage[] {
  const photos = new Map<string, ListingImage>();
  for (const { listing, session } of upcomingSessions(schedule, now)) {
    if (session.dateIso < range.from || session.dateIso > range.to) continue;
    for (const image of listing.images) {
      if (!photos.has(image.url) && !PRESET_PATH.test(image.url)) {
        photos.set(image.url, image);
      }
    }
  }
  return [...photos.values()];
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// The middle part of a photo that fills the space without stretching
export function coverCrop(
  photo: { width: number; height: number },
  space: { width: number; height: number },
): Box {
  const scale = Math.max(
    space.width / photo.width,
    space.height / photo.height,
  );
  const width = space.width / scale;
  const height = space.height / scale;
  return {
    x: (photo.width - width) / 2,
    y: (photo.height - height) / 2,
    width,
    height,
  };
}
