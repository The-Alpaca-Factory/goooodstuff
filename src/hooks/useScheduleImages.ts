import { useCallback, useEffect, useState } from 'react';
import { captureException } from '../services/analytics';
import type { ScheduleImageInput } from '../utils/scheduleImage';
import { drawScheduleImages, PhotoError } from '../utils/scheduleImageDraw';

export interface ScheduleImageFile {
  file: File;
  url: string;
  alt: string;
}

// A download that just started still reads its URL
const REVOKE_AFTER_MS = 30_000;

// The images for `key`, the input as JSON, made before any tap: Safari shares only directly after one
export function useScheduleImages(key: string | null, filePrefix: string) {
  const [attempt, setAttempt] = useState(0);
  const [made, setMade] = useState<{
    key: string;
    attempt: number;
    images: ScheduleImageFile[] | null;
    photoFailed?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!key) return;
    let stopped = false;
    const urls: string[] = [];
    const input = JSON.parse(key) as ScheduleImageInput;
    drawScheduleImages(input, () => stopped).then(
      (drawn) => {
        if (stopped) return;
        const images = drawn.map(({ blob, alt }, i) => {
          const file = new File(
            [blob],
            `${filePrefix}-${input.design}-${i + 1}.png`,
            { type: 'image/png' },
          );
          const url = URL.createObjectURL(file);
          urls.push(url);
          return { file, url, alt };
        });
        setMade({ key, attempt, images });
      },
      (error: unknown) => {
        if (stopped) return;
        const photoFailed = error instanceof PhotoError;
        // A photo that cannot be read is not a fault of the app
        if (!photoFailed) captureException(error);
        setMade({ key, attempt, images: null, photoFailed });
      },
    );
    return () => {
      stopped = true;
      if (urls.length === 0) return;
      setTimeout(
        () => urls.forEach((url) => URL.revokeObjectURL(url)),
        REVOKE_AFTER_MS,
      );
    };
  }, [key, filePrefix, attempt]);

  const current = made?.key === key && made.attempt === attempt ? made : null;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    images: current?.images ?? null,
    failed: current !== null && current.images === null,
    photoFailed: current?.photoFailed ?? false,
    retry,
  };
}
