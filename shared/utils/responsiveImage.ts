const PRESET_ACTIVITY_IMAGE =
  /^(\/(?:[^/\s]+\/)*images\/activities\/(?:cooking|heritage|kayak|pottery|wine|yoga)-[1-3])\.webp$/;

// Resized variants exist only for bundled preset photos; Storage URLs are served as uploaded.
export function getActivityImageSrcSet(url: string): string | undefined {
  const match = PRESET_ACTIVITY_IMAGE.exec(url);
  if (!match) return undefined;
  return `${match[1]}-400w.webp 400w, ${match[1]}-600w.webp 600w, ${match[1]}-800w.webp 800w`;
}

// Shared by the listing hero <img> and the Worker's preload link: the two must match or the browser downloads the photo twice.
export const LISTING_HERO_SIZES = '(min-width: 448px) 448px, 100vw';
