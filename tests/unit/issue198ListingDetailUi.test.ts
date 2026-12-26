// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ListingCardGrid } from '../../src/components/discover/ListingCardGrid';
import { PhotoCarousel } from '../../src/components/listing/PhotoCarousel';
import { ListingSummary } from '../../src/components/listing/ListingSummary';
import { ListingLinkRows } from '../../src/components/listing/ListingLinkRows';
import { ListingBookBar } from '../../src/components/listing/ListingBookBar';
import { ListingPolicyAndHost } from '../../src/components/listing/ListingPolicyAndHost';
import { makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const text = () => container.textContent ?? '';

describe('Discover cards: 4:3 framing & "From ฿..." pricing', () => {
  it('keeps 4:3 cards and renders "From ฿..." for varying package tiers', async () => {
    const listing = makeWorkshop({
      price: 890,
      pricingOptions: [
        { id: 's', name: '30 ml', price: 890, seatsPerUnit: 1 },
        { id: 'l', name: '50 ml', price: 1290, seatsPerUnit: 1 },
      ],
    });

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(ListingCardGrid, {
            listings: [listing],
            selectedDate: null,
            onResetFilters: vi.fn(),
          }),
        ),
      );
    });

    expect(container.innerHTML).toContain('aspect-[4/3]');
    expect(text()).toContain('From ฿890');
  });
});

describe('PhotoCarousel 4:5 framing & Lightbox', () => {
  it('uses 4:5 portrait framing and opens an uncropped object-contain Lightbox with keyboard navigation & Escape', async () => {
    await act(async () => {
      root.render(
        createElement(PhotoCarousel, {
          images: [
            {
              url: 'https://img.test/poster1.jpg',
              alt: 'Poster 1',
              caption: 'Schedule & pricing poster',
            },
            {
              url: 'https://img.test/poster2.jpg',
              alt: 'Poster 2',
              caption: 'Finished pieces',
            },
          ],
          title: 'Perfume Lab',
          isSaved: false,
          onBack: vi.fn(),
          onToggleSave: vi.fn(),
          onShare: vi.fn(),
        }),
      );
    });

    expect(container.innerHTML).toContain('aspect-[4/5]');

    const openBtn = container.querySelector(
      'button[aria-label="View photo 1 of 2 uncropped"]',
    ) as HTMLButtonElement;
    expect(openBtn).not.toBeNull();

    await act(async () => {
      openBtn.click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.innerHTML).toContain('object-contain');
    expect(dialog?.textContent).toContain('1 / 2');
    expect(dialog?.textContent).toContain('Schedule & pricing poster');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    });
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain(
      '2 / 2',
    );
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain(
      'Finished pieces',
    );

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe('ListingDetail IG caption, highlights, packages, Maps, and policy', () => {
  it('renders IG captions with line breaks, highlights, takeHome, youthNote, package options, and https Google Maps link', async () => {
    const listing = makeWorkshop({
      tagline: '✨ Blend your signature scent',
      price: 1290,
      highlights: ['All oils included', 'Beginner friendly'],
      youthAllowed: true,
      youthNote: 'Ages 10+',
      googleMapsUrl: 'https://maps.app.goo.gl/perfume-studio',
      pricingOptions: [
        {
          id: 'p1',
          name: '30 ml Bottle',
          price: 1290,
          seatsPerUnit: 1,
          description: 'Carry-on size',
        },
        { id: 'p2', name: 'Buddy Pack', price: 2400, seatsPerUnit: 2 },
      ],
      cancellationPolicyCode: 'non_refundable',
      cancellationPolicy:
        'Non-refundable · contact your host directly via social media / Host Contact to arrange any cancellation or reschedule',
      about: {
        intro: '✨ Blend your signature scent\nLine 2 with emojis 🎨',
        steps: [],
        included: [],
        takeHome: 'Your custom 30 ml perfume bottle',
        goodToKnow: [],
      },
    });

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(ListingSummary, {
            listing,
            displayedRating: 0,
            displayedReviewCount: 0,
          }),
          createElement(ListingLinkRows, {
            about: listing.about,
            displayedRating: 0,
            displayedReviewCount: 0,
            canSubmitReview: false,
            onOpenAbout: vi.fn(),
            onOpenReviews: vi.fn(),
          }),
          createElement(ListingPolicyAndHost, { listing, origin: '/discover' }),
          createElement(ListingBookBar, {
            price: listing.price,
            pricingOptions: listing.pricingOptions,
            bookPath: '/listings/clay-ari/book',
            origin: '/discover',
          }),
        ),
      );
    });

    expect(text()).toContain('From ฿1,290');
    expect(text()).toContain('Line 2 with emojis 🎨');
    expect(text()).toContain('All oils included');
    expect(text()).toContain('Beginner friendly');
    expect(text()).toContain('Your custom 30 ml perfume bottle');
    expect(text()).toContain('Ages 10+');
    expect(text()).toContain('30 ml Bottle');
    expect(text()).toContain('Buddy Pack');
    expect(text()).toContain('2 seats');
    expect(text()).toContain(
      'Non-refundable · contact your host directly via social media / Host Contact to arrange any cancellation or reschedule',
    );
    // Caption-only listing hides the empty About this listing boilerplate row
    expect(text()).not.toContain('About this listing');

    const mapLink = container.querySelector(
      'a[href="https://maps.app.goo.gl/perfume-studio"]',
    ) as HTMLAnchorElement;
    expect(mapLink).not.toBeNull();
    expect(mapLink.getAttribute('target')).toBe('_blank');
    expect(mapLink.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('hides unsafe non-https Google Maps URLs and keeps About row when structured steps exist', async () => {
    const listing = makeWorkshop({
      googleMapsUrl: 'javascript:alert(1)',
      about: {
        intro: 'Structured workshop',
        steps: [{ title: 'Step 1', description: 'Center clay' }],
        included: ['Clay'],
        goodToKnow: [],
      },
    });

    await act(async () => {
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(ListingSummary, {
            listing,
            displayedRating: 4.8,
            displayedReviewCount: 3,
          }),
          createElement(ListingLinkRows, {
            about: listing.about,
            displayedRating: 4.8,
            displayedReviewCount: 3,
            canSubmitReview: false,
            onOpenAbout: vi.fn(),
            onOpenReviews: vi.fn(),
          }),
        ),
      );
    });

    expect(text()).not.toContain('Open in Google Maps');
    expect(text()).toContain('About this listing');
    expect(text()).toContain("What you'll do, what's included");
    expect(text()).not.toContain('good to know');
  });
});
