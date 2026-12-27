// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { changeAppLanguage } from '../../../src/i18n/i18n';
import { MobileShell } from '../../../src/components/MobileShell';
import { DiscoverScreen } from '../../../src/components/discover/DiscoverScreen';
import { ALL_CATEGORIES } from '../../../shared/data/listings';
import {
  mapPublishedListingRows,
  type DbListingCardRow,
} from '../../../shared/services/listingCardMapper';
import type { Listing, ListingCategory } from '../../../shared/types';
import { sortDiscoverListings } from '../../../src/utils/discoverListingQuery';
import {
  escapeHtml,
  pickFirstScreenListings,
  renderDiscoverFirstScreen,
} from '../../../worker/discoverMarkup';

const NOW = new Date('2026-12-10T00:00:00Z');

function row(
  slug: string,
  overrides: Partial<DbListingCardRow> = {},
  sessionOverrides: Record<string, unknown> = {},
): DbListingCardRow {
  return {
    id: `id-${slug}`,
    studio_id: 's1',
    slug,
    title: `Title ${slug}`,
    tagline: 'Tagline',
    category: 'Craft',
    custom_category_label: null,
    neighborhood: 'Ari',
    meeting_point: 'Ari BTS',
    price: 900,
    youth_allowed: false,
    youth_price: null,
    duration_hours: 2,
    max_group_size: 8,
    images: [{ url: '/images/activities/pottery-1.webp', alt: 'A pot' }],
    status: 'published',
    rating_avg: 4.5,
    review_count: 3,
    created_at: '2026-01-01T00:00:00Z',
    studio: { id: 's1', name: 'Studio', verification_status: 'approved' },
    sessions: [
      {
        id: `sess-${slug}`,
        listing_id: `id-${slug}`,
        starts_at: '2026-12-20T07:00:00Z',
        ends_at: '2026-12-20T09:00:00Z',
        capacity: 8,
        booked_seats: 2,
        status: 'open',
        ...sessionOverrides,
      },
    ],
    ...overrides,
  } as DbListingCardRow;
}

const ROWS: DbListingCardRow[] = [
  row('a'),
  row('b', { images: [{ url: 'https://cdn.example.com/b.jpg', alt: 'B' }] }),
  row(
    'c',
    { price: 0, rating_avg: 0, review_count: 0, category: 'Food' },
    { booked_seats: 8, status: 'full' },
  ),
  row('d', { title: 'Tom & "Jerry" <b>bold</b>', category: 'Other' }),
  row('e', {
    images: [],
    category: 'Wellness',
    rating_avg: 4.9,
    pricing_options: [
      { id: 'one', name: 'One', price: 900, seatsPerUnit: 1 },
      { id: 'two', name: 'Two', price: 1500, seatsPerUnit: 2 },
    ],
  }),
  row('f', { category: 'Outdoor', custom_category_label: 'Kayak' }),
  row('g', { category: 'Social', rating_avg: 3.1 }),
  row('h', { category: 'Culture', rating_avg: 2 }),
];

function canonical(html: string): string {
  const doc = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    'text/html',
  );
  doc.querySelectorAll('link[rel="preload"]').forEach((el) => el.remove());
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    const attrs = [...el.attributes]
      .filter((a) => a.name !== 'data-discover')
      .map((a) => `${a.name}="${a.value}"`)
      .sort()
      .join(' ');
    const children = [...el.childNodes].map(walk).join('');
    return `<${el.tagName.toLowerCase()} ${attrs}>${children}</${el.tagName.toLowerCase()}>`;
  };
  return walk(doc.body);
}

function reactFirstScreen(all: Listing[]): string {
  const hasOther = all.some((l) => l.category === 'Other');
  const categories: ListingCategory[] = hasOther
    ? [...ALL_CATEGORIES, 'Other']
    : ALL_CATEGORIES;
  const noop = () => {};
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(
        MobileShell,
        null,
        createElement(DiscoverScreen, {
          listings: pickFirstScreenListings(all),
          listingCount: all.length,
          listingsLoading: false,
          listingsError: null,
          search: '',
          selectedDate: null,
          dateOpen: false,
          dateHeading: null,
          activeFilterCount: 0,
          categories,
          selectedCategories: [],
          categorySummary: null,
          showForYouContext: false,
          firstName: '',
          sortBy: 'top-rated',
          hasActiveFilters: false,
          onOpenMenu: noop,
          onOpenFilters: noop,
          onSearchChange: noop,
          onToggleDate: noop,
          onToggleCategory: noop,
          onClearCategories: noop,
          onSortChange: noop,
          onResetFilters: noop,
          onRetry: noop,
        }),
      ),
    ),
  );
}

describe('renderDiscoverFirstScreen', () => {
  it('matches the React Discover screen for the default state', () => {
    const listings = mapPublishedListingRows(ROWS, NOW);
    expect(canonical(renderDiscoverFirstScreen(listings))).toBe(
      canonical(reactFirstScreen(listings)),
    );
  });

  it('matches React without an Other category and with a single listing', () => {
    const listings = mapPublishedListingRows([row('solo')], NOW);
    expect(canonical(renderDiscoverFirstScreen(listings))).toBe(
      canonical(reactFirstScreen(listings)),
    );
  });

  it('matches the React screen in Thai', async () => {
    const listings = mapPublishedListingRows(ROWS, NOW);
    await changeAppLanguage('th');
    try {
      const html = renderDiscoverFirstScreen(listings, 'th');
      expect(html).toContain('aria-label="เปิดเมนู"');
      expect(html).toContain('เริ่มต้น ฿900');
      expect(html).toContain('อา. 14:00');
      expect(html).toContain('>สำรวจ</h1>');
      expect(html).toContain('เหลือ 6 ที่');
      expect(html).toContain('<span>งานฝีมือ</span>');
      expect(canonical(html)).toBe(canonical(reactFirstScreen(listings)));
    } finally {
      await changeAppLanguage('en');
    }
  });

  it('renders only the first row of cards, best rated first, with the first image eager and high priority', () => {
    const listings = mapPublishedListingRows(ROWS, NOW);
    const doc = new DOMParser().parseFromString(
      renderDiscoverFirstScreen(listings),
      'text/html',
    );
    const links = [...doc.querySelectorAll('a[href^="/listings/"]')];
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute('href')).toBe('/listings/e');
    const images = [...doc.querySelectorAll('img')];
    expect(images[0].getAttribute('fetchpriority')).toBe('high');
    expect(images[0].getAttribute('loading')).toBe('eager');
    expect(images[1].getAttribute('loading')).toBe('eager');
    expect(images[1].hasAttribute('fetchpriority')).toBe(false);
    expect(doc.querySelector('main p')?.textContent).toBe(
      'All listings · 8 listings',
    );
  });

  it('puts the same cards first as the app, with no-date Listings last', () => {
    const listings = mapPublishedListingRows(
      [
        row('no-dates', { rating_avg: 5, sessions: [] }),
        row('sold-out', { rating_avg: 4.9 }, { booked_seats: 8 }),
        row('low', { rating_avg: 2 }),
        row('high', { rating_avg: 4 }),
      ],
      NOW,
    );
    const app = sortDiscoverListings(listings, 'top-rated', null, {
      name: '',
      tagline: '',
      email: '',
      phone: '',
      interests: [],
      savedAreas: [],
      onboardingCompleted: true,
    }).map((l) => l.slug);
    expect(app).toEqual(['high', 'low', 'sold-out', 'no-dates']);
    expect(pickFirstScreenListings(listings).map((l) => l.slug)).toEqual(
      app.slice(0, 2),
    );
  });

  it('escapes host-controlled text so it cannot add markup', () => {
    const listings = mapPublishedListingRows(
      [
        row('x', {
          title: '</h3><script>alert(1)</script>',
          neighborhood: '"><img src=x onerror=alert(1)>',
          images: [
            { url: 'https://cdn.example.com/a.jpg', alt: '" onload="x' },
          ],
        }),
      ],
      NOW,
    );
    const html = renderDiscoverFirstScreen(listings);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelectorAll('script')).toHaveLength(0);
    expect(doc.querySelectorAll('img')).toHaveLength(1);
    expect(doc.querySelector('img')?.getAttribute('onload')).toBeNull();
    expect(doc.querySelector('h3')?.textContent).toBe(
      '</h3><script>alert(1)</script>',
    );
  });

  it('drops image URLs that are not https or an app path', () => {
    const listings = mapPublishedListingRows(
      [row('x', { images: [{ url: 'http://evil.example/a.jpg', alt: 'a' }] })],
      NOW,
    );
    const html = renderDiscoverFirstScreen(listings);
    expect(html).not.toContain('evil.example');
  });
});

describe('escapeHtml', () => {
  it('escapes the five HTML metacharacters', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    );
  });
});
