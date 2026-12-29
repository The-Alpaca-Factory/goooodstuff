// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { ListingVideoHero } from '../../src/components/listing/ListingVideoHero';
import { ListingVideoPlayer } from '../../src/components/listing/ListingVideoPlayer';
import { changeAppLanguage } from '../../src/i18n/i18n';
import type { ListingVideo } from '../../shared/types';

const TIKTOK: ListingVideo = { platform: 'tiktok', id: '7312345678901234567' };
const REEL: ListingVideo = { platform: 'instagram', id: 'C9xYz12AbCd' };

async function playerName(
  video: ListingVideo,
  language: 'en' | 'th',
): Promise<string | null | undefined> {
  await changeAppLanguage(language);
  const html = renderToStaticMarkup(
    createElement(ListingVideoPlayer, { video }),
  );
  const page = new DOMParser().parseFromString(html, 'text/html');
  return page.querySelector('iframe')?.getAttribute('title');
}

describe('ListingVideoPlayer accessible name', () => {
  afterEach(async () => {
    await changeAppLanguage('en');
  });

  // The stored TikTok ID does not say if the post is a video or photos
  it.each([
    ['en', TIKTOK, 'TikTok post'],
    ['en', REEL, 'Instagram post'],
    ['th', TIKTOK, 'โพสต์จาก TikTok'],
    ['th', REEL, 'โพสต์จาก Instagram'],
  ] as const)(
    'in %s fits every kind of post',
    async (language, video, name) => {
      expect(await playerName(video, language)).toBe(name);
    },
  );
});

describe('ListingVideoHero close button', () => {
  afterEach(async () => {
    await changeAppLanguage('en');
  });

  it.each([
    ['en', 'Close post'],
    ['th', 'ปิดโพสต์'],
  ] as const)('in %s fits every kind of post', async (language, name) => {
    await changeAppLanguage(language);
    const html = renderToStaticMarkup(
      createElement(ListingVideoHero, {
        video: TIKTOK,
        onBack: () => {},
        onClose: () => {},
      }),
    );
    const page = new DOMParser().parseFromString(html, 'text/html');
    const names = [...page.querySelectorAll('button')].map((button) =>
      button.getAttribute('aria-label'),
    );
    expect(names[1]).toBe(name);
  });
});
