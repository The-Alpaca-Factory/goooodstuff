// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { INJECTED_LISTINGS_ELEMENT_ID } from '../../shared/services/listingCardQuery';
import {
  readInjectedListings,
  resetInjectedListingsForTests,
} from '../../src/services/prefetchedListings';

const ROW = {
  id: 'l1',
  studio_id: 's1',
  slug: 'clay-ari',
  title: 'Clay </script> <',
  tagline: 't',
  category: 'Craft',
  custom_category_label: null,
  neighborhood: 'Ari',
  meeting_point: 'm',
  price: 900,
  youth_allowed: false,
  youth_price: null,
  duration_hours: 2,
  max_group_size: 8,
  images: [],
  status: 'published',
  rating_avg: 4.5,
  review_count: 3,
  created_at: '2026-01-01T00:00:00Z',
  studio: { id: 's1', name: 'S', verification_status: 'approved' },
  sessions: [],
};

function setBlock(text: string | null) {
  document.body.innerHTML =
    text === null
      ? ''
      : `<script type="application/json" id="${INJECTED_LISTINGS_ELEMENT_ID}"></script>`;
  if (text !== null) {
    document.getElementById(INJECTED_LISTINGS_ELEMENT_ID)!.textContent = text;
  }
}

describe('readInjectedListings', () => {
  beforeEach(() => {
    resetInjectedListingsForTests();
  });

  it('returns null when the Worker did not inject anything', () => {
    setBlock(null);
    expect(readInjectedListings()).toBeNull();
  });

  it('maps the injected rows like the early fetch does', () => {
    setBlock(JSON.stringify([ROW]).replace(/</g, '\\u003c'));
    const listings = readInjectedListings();
    expect(listings).toHaveLength(1);
    expect(listings![0].slug).toBe('clay-ari');
    expect(listings![0].title).toBe('Clay </script> <');
  });

  it('keeps the first result for later reads', () => {
    setBlock(JSON.stringify([ROW]));
    const first = readInjectedListings();
    setBlock(null);
    expect(readInjectedListings()).toBe(first);
  });

  it('ignores broken or empty data', () => {
    setBlock('{not json');
    expect(readInjectedListings()).toBeNull();
    resetInjectedListingsForTests();
    setBlock('[]');
    expect(readInjectedListings()).toBeNull();
  });

  it('drops rows that are not public', () => {
    setBlock(JSON.stringify([{ ...ROW, status: 'draft' }]));
    expect(readInjectedListings()).toBeNull();
  });
});
