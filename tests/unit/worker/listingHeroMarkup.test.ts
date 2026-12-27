// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { LISTING_HERO_BOX_CLASS } from '../../../src/components/listing/ListingHeroImage';
import { PhotoCarousel } from '../../../src/components/listing/PhotoCarousel';
import { INJECTED_LISTING_HERO_ELEMENT_ID } from '../../../shared/services/listingCardQuery';
import { readInjectedListingHero } from '../../../src/services/listingHero';
import { buildHeroData, buildHeroPlaceholder } from '../../../worker/listing';

const IMAGE_ATTRS = [
  'src',
  'srcset',
  'sizes',
  'fetchpriority',
  'width',
  'height',
  'alt',
] as const;

function firstImage(html: string): HTMLImageElement {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.querySelector('img') as HTMLImageElement;
}

describe('listing hero markup', () => {
  for (const url of [
    '/images/activities/pottery-1.webp',
    'https://x.supabase.co/storage/v1/object/public/a.webp',
  ]) {
    it(`matches PhotoCarousel's first image for ${url}`, () => {
      const image = { url, alt: 'A "pot" & <more>' };
      const carousel = renderToStaticMarkup(
        createElement(PhotoCarousel, {
          images: [
            image,
            { url: '/images/activities/pottery-2.webp', alt: '' },
          ],
          title: 'T',
          isSaved: false,
          onBack: () => {},
          onToggleSave: () => {},
          onShare: () => {},
        }),
      );
      const react = firstImage(carousel);
      const worker = firstImage(buildHeroPlaceholder(url, image.alt));
      for (const attr of IMAGE_ATTRS) {
        expect(worker.getAttribute(attr)).toBe(react.getAttribute(attr));
      }
    });
  }

  it('uses the same 4:5 box as the carousel', () => {
    expect(LISTING_HERO_BOX_CLASS).toContain('aspect-[4/5]');
    expect(buildHeroPlaceholder('/a.webp', '')).toContain('aspect-ratio:4/5');
  });
});

describe('injected hero data', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('is read back for the same slug only', () => {
    document.body.innerHTML = buildHeroData(
      'pottery',
      '/a.webp',
      '</script>"x',
    );
    expect(
      document.getElementById(INJECTED_LISTING_HERO_ELEMENT_ID)?.textContent,
    ).not.toContain('<');
    expect(readInjectedListingHero('pottery')).toEqual({
      url: '/a.webp',
      alt: '</script>"x',
    });
    expect(readInjectedListingHero('yoga')).toBeNull();
    expect(readInjectedListingHero(undefined)).toBeNull();
  });

  it('is null without a block or with bad JSON', () => {
    expect(readInjectedListingHero('pottery')).toBeNull();
    document.body.innerHTML = `<script type="application/json" id="${INJECTED_LISTING_HERO_ELEMENT_ID}">{</script>`;
    expect(readInjectedListingHero('pottery')).toBeNull();
  });
});
