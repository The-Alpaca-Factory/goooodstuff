import { useEffect, useRef, useState } from 'react';
import type { ListingImage } from '../types';

export interface SchedulePhoto {
  url: string;
  alt: string;
  kind: 'listing' | 'upload';
}

// `offered` is null until the schedule is there. The choice then stays when the dates change.
export function useSchedulePhoto(offered: ListingImage[] | null) {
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
  if (offered && chosen === undefined) setChosen(listing[0] ?? null);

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
