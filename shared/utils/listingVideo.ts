import type { ListingVideo, ListingVideoPlatform } from '../types';

export const LISTING_VIDEO_ERROR =
  'Paste a TikTok video, TikTok photo post or Instagram Reel link.';

// Keep in step with the listings_video_valid check in the database
export const TIKTOK_VIDEO_ID_PATTERN = /^[0-9]{8,25}$/;
export const INSTAGRAM_REEL_CODE_PATTERN = /^[A-Za-z0-9_-]{5,40}$/;

export type ParsedListingVideoUrl =
  | { kind: 'empty' }
  | { kind: 'video'; video: ListingVideo }
  // A vt./vm.tiktok.com share link: only the Worker can follow it to the video ID
  | { kind: 'tiktokShortLink'; url: string }
  | { kind: 'invalid' };

const TIKTOK_HOSTS = new Set(['tiktok.com', 'www.tiktok.com', 'm.tiktok.com']);
const TIKTOK_SHORT_HOSTS = new Set(['vt.tiktok.com', 'vm.tiktok.com']);
const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com']);

function toUrl(raw: string): URL | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
    ? raw
    : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export function parseTikTokVideoPath(pathname: string): string | null {
  const segments = pathname.split('/').filter(Boolean);
  // /@user/video/{id} or /@user/photo/{id}, plus the /video/{id} that the form shows for a saved video or photo post
  const videoIndex = segments.findIndex(
    (segment) => segment === 'video' || segment === 'photo',
  );
  if (
    videoIndex !== -1 &&
    (videoIndex === 0 || (videoIndex === 1 && segments[0]?.startsWith('@'))) &&
    segments.length === videoIndex + 2
  ) {
    const id = segments[videoIndex + 1] ?? '';
    return TIKTOK_VIDEO_ID_PATTERN.test(id) ? id : null;
  }
  // Older short links can land on m.tiktok.com/v/{id}.html
  const legacy = /^\/v\/([0-9]{8,25})\.html$/.exec(pathname);
  return legacy ? legacy[1] : null;
}

export function isTikTokHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'tiktok.com' || host.endsWith('.tiktok.com');
}

export function parseListingVideoUrl(raw: string): ParsedListingVideoUrl {
  const value = raw.trim();
  if (!value) return { kind: 'empty' };
  const url = toUrl(value);
  if (!url || url.username || url.password || url.port) {
    return { kind: 'invalid' };
  }
  const host = url.hostname.toLowerCase();

  if (TIKTOK_HOSTS.has(host)) {
    const id = parseTikTokVideoPath(url.pathname);
    return id
      ? { kind: 'video', video: { platform: 'tiktok', id } }
      : { kind: 'invalid' };
  }

  if (TIKTOK_SHORT_HOSTS.has(host)) {
    const segments = url.pathname.split('/').filter(Boolean);
    return segments.length === 1 && /^[A-Za-z0-9]{4,20}$/.test(segments[0])
      ? { kind: 'tiktokShortLink', url: `https://${host}/${segments[0]}/` }
      : { kind: 'invalid' };
  }

  if (INSTAGRAM_HOSTS.has(host)) {
    const segments = url.pathname.split('/').filter(Boolean);
    const [kind, code] = segments;
    return segments.length === 2 &&
      (kind === 'reel' || kind === 'reels') &&
      INSTAGRAM_REEL_CODE_PATTERN.test(code)
      ? { kind: 'video', video: { platform: 'instagram', id: code } }
      : { kind: 'invalid' };
  }

  return { kind: 'invalid' };
}

export function isListingVideo(value: unknown): value is ListingVideo {
  if (!value || typeof value !== 'object') return false;
  const { platform, id } = value as { platform?: unknown; id?: unknown };
  if (typeof id !== 'string') return false;
  if (platform === 'tiktok') return TIKTOK_VIDEO_ID_PATTERN.test(id);
  if (platform === 'instagram') return INSTAGRAM_REEL_CODE_PATTERN.test(id);
  return false;
}

export function parseStoredListingVideo(value: unknown): ListingVideo | null {
  return isListingVideo(value)
    ? { platform: value.platform, id: value.id }
    : null;
}

export function listingVideoPageUrl(video: ListingVideo): string {
  return video.platform === 'tiktok'
    ? `https://www.tiktok.com/video/${video.id}`
    : `https://www.instagram.com/reel/${video.id}/`;
}

export function listingVideoEmbedUrl(video: ListingVideo): string {
  return video.platform === 'tiktok'
    ? `https://www.tiktok.com/player/v1/${video.id}?autoplay=1&rel=0`
    : `https://www.instagram.com/reel/${video.id}/embed`;
}

export function listingVideoPlatformName(
  platform: ListingVideoPlatform,
): string {
  return platform === 'tiktok' ? 'TikTok' : 'Instagram';
}
