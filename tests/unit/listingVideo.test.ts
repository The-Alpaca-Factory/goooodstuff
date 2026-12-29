import { describe, expect, it } from 'vitest';
import {
  isListingVideo,
  listingVideoEmbedUrl,
  listingVideoPageUrl,
  parseListingVideoUrl,
  parseStoredListingVideo,
} from '../../shared/utils/listingVideo';

const TIKTOK_ID = '7312345678901234567';

describe('parseListingVideoUrl', () => {
  it.each([
    `https://www.tiktok.com/@ari.ceramics/video/${TIKTOK_ID}`,
    `https://www.tiktok.com/@ari.ceramics/video/${TIKTOK_ID}?is_from_webapp=1&sender_device=pc`,
    `tiktok.com/@ari/video/${TIKTOK_ID}/`,
    `https://m.tiktok.com/v/${TIKTOK_ID}.html`,
    `https://www.tiktok.com/video/${TIKTOK_ID}`,
    `https://www.tiktok.com/@ari.ceramics/photo/${TIKTOK_ID}`,
    `https://www.tiktok.com/@ari/photo/${TIKTOK_ID}?_r=1&_t=abc`,
    `  https://www.tiktok.com/@ari/video/${TIKTOK_ID}  `,
  ])('reads a TikTok post ID from %s', (url) => {
    expect(parseListingVideoUrl(url)).toEqual({
      kind: 'video',
      video: { platform: 'tiktok', id: TIKTOK_ID },
    });
  });

  it.each([
    ['https://vt.tiktok.com/ZSabc123/', 'https://vt.tiktok.com/ZSabc123/'],
    ['vm.tiktok.com/ZMxyz789', 'https://vm.tiktok.com/ZMxyz789/'],
    [
      'https://vt.tiktok.com/ZSabc123/?share=1',
      'https://vt.tiktok.com/ZSabc123/',
    ],
  ])('marks the short link %s for the Worker', (url, normalized) => {
    expect(parseListingVideoUrl(url)).toEqual({
      kind: 'tiktokShortLink',
      url: normalized,
    });
  });

  it.each([
    'https://www.instagram.com/reel/C9xYz12AbCd/',
    'https://www.instagram.com/reel/C9xYz12AbCd/?igsh=MTc4MmM1YmI2Ng==',
    'https://instagram.com/reels/C9xYz12AbCd',
    'instagram.com/reel/C9xYz12AbCd',
  ])('reads an Instagram Reel code from %s', (url) => {
    expect(parseListingVideoUrl(url)).toEqual({
      kind: 'video',
      video: { platform: 'instagram', id: 'C9xYz12AbCd' },
    });
  });

  it.each([
    'https://www.instagram.com/p/C9xYz12AbCd/',
    'https://www.instagram.com/ari.ceramics/',
    'https://www.tiktok.com/@ari.ceramics',
    'https://www.tiktok.com/@ari/photo/abc',
    'https://www.tiktok.com/@ari/photo/7312345678901234567/extra',
    'https://www.tiktok.com/@ari/photo',
    'https://www.youtube.com/shorts/abc123',
    'https://evil.example/www.tiktok.com/@ari/video/7312345678901234567',
    'https://www.tiktok.com.evil.example/@ari/video/7312345678901234567',
    'https://user:pass@www.tiktok.com/@ari/video/7312345678901234567',
    'https://www.tiktok.com:8443/@ari/video/7312345678901234567',
    'https://vt.tiktok.com/',
    'https://vt.tiktok.com/a/b/',
    'javascript:alert(1)',
    'not a link',
  ])('refuses %s', (url) => {
    expect(parseListingVideoUrl(url)).toEqual({ kind: 'invalid' });
  });

  it('treats a blank value as no video', () => {
    expect(parseListingVideoUrl('   ')).toEqual({ kind: 'empty' });
  });
});

describe('stored Listing Video', () => {
  it('accepts only a known platform with a well-formed ID', () => {
    expect(isListingVideo({ platform: 'tiktok', id: TIKTOK_ID })).toBe(true);
    expect(isListingVideo({ platform: 'instagram', id: 'C9xYz12AbCd' })).toBe(
      true,
    );
    expect(isListingVideo({ platform: 'youtube', id: 'abc' })).toBe(false);
    expect(isListingVideo({ platform: 'tiktok', id: 'abc' })).toBe(false);
    expect(isListingVideo({ platform: 'instagram', id: '../x' })).toBe(false);
    expect(isListingVideo(null)).toBe(false);
  });

  it('drops extra keys and bad values when it reads a row', () => {
    expect(
      parseStoredListingVideo({ platform: 'tiktok', id: TIKTOK_ID, x: 1 }),
    ).toEqual({ platform: 'tiktok', id: TIKTOK_ID });
    expect(parseStoredListingVideo('tiktok')).toBeNull();
  });

  it('builds the embed and page URLs', () => {
    const tiktok = { platform: 'tiktok', id: TIKTOK_ID } as const;
    const reel = { platform: 'instagram', id: 'C9xYz12AbCd' } as const;
    expect(listingVideoEmbedUrl(tiktok)).toBe(
      `https://www.tiktok.com/player/v1/${TIKTOK_ID}?autoplay=1&rel=0`,
    );
    expect(listingVideoEmbedUrl(reel)).toBe(
      'https://www.instagram.com/reel/C9xYz12AbCd/embed',
    );
    // The form shows the page URL for a saved video, so it must parse back to the same video
    for (const video of [tiktok, reel]) {
      expect(parseListingVideoUrl(listingVideoPageUrl(video))).toEqual({
        kind: 'video',
        video,
      });
    }
  });
});
