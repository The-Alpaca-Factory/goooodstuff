import { describe, expect, it } from 'vitest';
import {
  mapDbListingCardToListing,
  type DbListingCardRow,
} from '../../src/services/listingsService';

const NOW = new Date('2026-12-10T00:00:00Z');

function makeRow(overrides: Partial<DbListingCardRow> = {}): DbListingCardRow {
  return {
    id: 'l1',
    studio_id: 's1',
    slug: 'clay-ari',
    title: 'Clay',
    tagline: 'Hands in clay',
    category: 'Pottery',
    custom_category_label: null,
    neighborhood: 'Ari',
    meeting_point: 'Ari BTS',
    price: 900,
    youth_allowed: true,
    youth_price: 450,
    duration_hours: 2,
    max_group_size: 6,
    images: [{ url: 'https://example.com/a.jpg', alt: 'a' }],
    status: 'published',
    rating_avg: 4.5,
    review_count: 3,
    created_at: '2026-12-01T00:00:00Z',
    studio: { id: 's1', name: 'Ari Studio', verification_status: 'approved' },
    sessions: [
      {
        id: 'x1',
        listing_id: 'l1',
        starts_at: '2026-12-12T07:00:00Z',
        ends_at: '2026-12-12T09:00:00Z',
        capacity: 6,
        booked_seats: 2,
        status: 'open',
      },
    ],
    ...overrides,
  };
}

describe('mapDbListingCardToListing', () => {
  it('maps card fields and sessions', () => {
    const listing = mapDbListingCardToListing(makeRow(), NOW);
    expect(listing.slug).toBe('clay-ari');
    expect(listing.hostName).toBe('Ari Studio');
    expect(listing.sessions).toHaveLength(1);
    expect(listing.remainingSeats).toBe(4);
    expect(listing.nextSession?.id).toBe('x1');
    expect(listing.youthPrice).toBe(450);
  });

  it('marks the listing as card-only with empty detail fields', () => {
    const listing = mapDbListingCardToListing(makeRow(), NOW);
    expect(listing.cardOnly).toBe(true);
    expect(listing.about).toEqual({
      intro: '',
      steps: [],
      included: [],
      goodToKnow: [],
    });
    expect(listing.hostBio).toBe('');
    expect(listing.meetingNote).toBeUndefined();
    expect(listing.cancellationPolicyCode).toBeUndefined();
    expect(listing.promptPayQr).toBeUndefined();
  });

  it('accepts an array studio embed and a missing studio', () => {
    const arr = mapDbListingCardToListing(
      makeRow({
        studio: [{ id: 's1', name: 'Arr', verification_status: 'approved' }],
      }),
      NOW,
    );
    expect(arr.hostName).toBe('Arr');
    const none = mapDbListingCardToListing(makeRow({ studio: null }), NOW);
    expect(none.hostName).toBe('Local Studio');
  });
});
