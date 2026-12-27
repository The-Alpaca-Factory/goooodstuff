import { useEffect, useRef, useState } from 'react';
import type { ListingImage } from '../../shared/types';

export interface SchedulePhoto {
  url: string;
  alt: string;
  kind: 'listing' | 'upload';
}

// `offered` is null until the schedule and the saved style are there. `none` starts without a photo. The choice then stays when the dates change.
export function useSchedulePhoto(
  offered: ListingImage[] | null,
  none: boolean,
) {
  const [chosen, setChosen] = useState<SchedulePhoto | null>();
  const [upload, setUpload] = useState<SchedulePhoto | null>(null);
  const uploadUrls = useRef<string[]>([]);

  useEffect(() => {
    const urls = uploadUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const listing = (offered ?? []).map(({ url, alt }): SchedulePhoto => ({
    url,
    alt,
    kind: 'listing',
  }));
  if (offered && chosen === undefined)
    setChosen((none ? null : listing[0]) ?? null);

  if (
    chosen?.kind === 'listing' &&
    !listing.some(({ url }) => url === chosen.url)
  ) {
    listing.push(chosen);
  }
  const photos = upload ? [upload, ...listing] : listing;

  return {
    photos,
    photo: chosen ?? null,
    // Puts back the photos of an earlier moment
    snapshot: () => () => {
      setChosen(chosen);
      setUpload(upload);
    },
    select: (url: string | null) =>
      setChosen(photos.find((photo) => photo.url === url) ?? null),
    // The file stays on this device
    addUpload: (file: File) => {
      const url = URL.createObjectURL(file);
      uploadUrls.current.push(url);
      const photo: SchedulePhoto = { url, alt: '', kind: 'upload' };
      setUpload(photo);
      setChosen(photo);
    },
  };
}
