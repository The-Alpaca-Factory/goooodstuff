import { describe, expect, it } from 'vitest';
import {
  buildListingSubmissionFields,
  canPublishListing,
  derivePriceInfo,
  extractEditableSessionTimes,
  getBookedCountsBySessionTime,
  getFirstErrorSection,
  getMaxBookedSeats,
  getStartedSessionKeys,
  countSessionKeys,
  isPaidPublishBlocked,
  resolveInitialCancellationPolicy,
  buildListingFormValuesFromListing,
  buildNewListingFormValues,
  resolveListingFormDefaults,
  toListingFieldErrors,
  validateListingForm,
  type ListingFormValues,
} from '../../src/utils/listingForm';
import type { Listing } from '../../shared/types';

const validValues: ListingFormValues = {
  images: [{ url: 'a.jpg', alt: 'a' }],
  title: 'Matcha Lab',
  category: 'Craft',
  customCategoryLabel: '',
  neighborhood: 'Ari',
  isOtherNeighborhood: false,
  customNeighborhood: '',
  meetingPoint: 'Front door',
  priceStr: '850',
  sessionTimes: { '2026-12-08': ['10:00'] },
  promptPayQr: { qrImageUrl: 'qr.png' } as ListingFormValues['promptPayQr'],
};

// Partial on purpose: each test sets only the fields it reads, so no default fills a gap.
function listing(overrides: Record<string, unknown>): Listing {
  return overrides as unknown as Listing;
}

describe('derivePriceInfo', () => {
  it('treats blank and negative input as invalid', () => {
    expect(derivePriceInfo('').isPriceValid).toBe(false);
    expect(derivePriceInfo('-5').isPriceValid).toBe(false);
    expect(derivePriceInfo('abc').isPriceValid).toBe(false);
  });

  it('detects free and paid listings', () => {
    expect(derivePriceInfo('0').isFreeListing).toBe(true);
    expect(derivePriceInfo('0.4').isFreeListing).toBe(true);
    const paid = derivePriceInfo('851');
    expect(paid.isPaidListing).toBe(true);
    expect(paid.youthPreviewPrice).toBe(426);
  });
});

describe('validateListingForm', () => {
  it('accepts a complete paid listing', () => {
    expect(validateListingForm(validValues, 'published')).toEqual({});
  });

  it('reports every missing required field', () => {
    const errors = validateListingForm(
      {
        ...validValues,
        images: [],
        title: ' ',
        category: 'Other',
        neighborhood: '',
        meetingPoint: '',
        priceStr: '',
        sessionTimes: { '2026-12-08': [] },
      },
      'paused',
    );
    expect(Object.keys(errors).sort()).toEqual(
      [
        'customCategory',
        'images',
        'meetingPoint',
        'neighborhood',
        'price',
        'slots',
        'title',
      ].sort(),
    );
  });

  it('uses the custom neighborhood when Other is selected', () => {
    const errors = validateListingForm(
      { ...validValues, isOtherNeighborhood: true, customNeighborhood: ' ' },
      'paused',
    );
    expect(errors.neighborhood).toBeDefined();
  });

  it('requires a PromptPay QR only when publishing a paid listing', () => {
    const noQr = { ...validValues, promptPayQr: null };
    expect(validateListingForm(noQr, 'published').promptPayQr).toBeDefined();
    expect(validateListingForm(noQr, 'paused').promptPayQr).toBeUndefined();
    expect(
      validateListingForm({ ...noQr, priceStr: '0' }, 'published').promptPayQr,
    ).toBeUndefined();
  });
});

describe('Listing Video in the form', () => {
  const video = { platform: 'tiktok', id: '7312345678901234567' } as const;

  it('blocks the save when a link is pasted but no video was found', () => {
    expect(
      validateListingForm(
        { ...validValues, videoUrl: 'https://example.com/x', video: null },
        'paused',
      ).video,
    ).toBe('Paste a TikTok video, TikTok photo post or Instagram Reel link.');
  });

  it('accepts no link, or a link that found a video', () => {
    expect(
      validateListingForm({ ...validValues, videoUrl: '  ' }, 'published')
        .video,
    ).toBeUndefined();
    expect(
      validateListingForm(
        { ...validValues, videoUrl: 'https://vt.tiktok.com/ZSabc/', video },
        'published',
      ).video,
    ).toBeUndefined();
  });

  it('maps the error to the link field and scrolls to the video section', () => {
    expect(toListingFieldErrors({ video: 'x' })).toEqual({ videoUrl: 'x' });
    expect(getFirstErrorSection({ video: 'x', title: 'x' })).toBe('video');
    expect(getFirstErrorSection({ video: 'x', images: 'x' })).toBe('photos');
  });

  it('fills the link field from a saved video', () => {
    const values = buildListingFormValuesFromListing(
      listing({
        neighborhood: 'Ari',
        images: [],
        about: {},
        category: 'Craft',
        price: 0,
        slots: {},
        video,
      }),
    );
    expect(values.video).toEqual(video);
    expect(values.videoUrl).toBe(
      'https://www.tiktok.com/video/7312345678901234567',
    );
    expect(
      buildListingFormValuesFromListing(
        listing({
          neighborhood: 'Ari',
          images: [],
          about: {},
          category: 'Craft',
          price: 0,
          slots: {},
        }),
      ).videoUrl,
    ).toBe('');
  });
});

describe('getFirstErrorSection', () => {
  it('follows the page order', () => {
    expect(getFirstErrorSection({})).toBeNull();
    expect(getFirstErrorSection({ promptPayQr: 'x', slots: 'x' })).toBe(
      'schedule',
    );
    expect(getFirstErrorSection({ customCategory: 'x', price: 'x' })).toBe(
      'basics',
    );
    expect(getFirstErrorSection({ meetingPoint: 'x', images: 'x' })).toBe(
      'photos',
    );
    expect(getFirstErrorSection({ meetingPoint: 'x', price: 'x' })).toBe(
      'location',
    );
    expect(getFirstErrorSection({ price: 'x' })).toBe('pricing');
    expect(getFirstErrorSection({ promptPayQr: 'x' })).toBe('promptPay');
  });
});

describe('session time helpers', () => {
  it('derives editable times from sessions and skips cancelled ones', () => {
    const result = extractEditableSessionTimes(
      listing({
        slots: {},
        sessions: [
          {
            dateIso: '2026-12-08',
            startTime: '14:00',
            status: 'open',
            bookedSeats: 0,
          },
          {
            dateIso: '2026-12-08',
            startTime: '10:00',
            status: 'open',
            bookedSeats: 0,
          },
          {
            dateIso: '2026-12-08',
            startTime: '10:00',
            status: 'open',
            bookedSeats: 0,
          },
          {
            dateIso: '2026-12-09',
            startTime: '09:00',
            status: 'cancelled',
            bookedSeats: 0,
          },
        ],
      }),
    );
    expect(result).toEqual({ '2026-12-08': ['10:00', '14:00'] });
  });

  it('falls back to slots when there are no sessions', () => {
    const result = extractEditableSessionTimes(
      listing({ slots: { '2026-12-10': ['11:00'] }, sessions: [] }),
    );
    expect(result).toEqual({ '2026-12-10': ['11:00'] });
  });

  it('counts booked seats per session and the maximum', () => {
    const sessions = listing({
      sessions: [
        {
          dateIso: '2026-12-08',
          startTime: '10:00',
          status: 'open',
          bookedSeats: 3,
        },
        {
          dateIso: '2026-12-08',
          startTime: '14:00',
          status: 'open',
          bookedSeats: 0,
        },
        {
          dateIso: '2026-12-09',
          startTime: '10:00',
          status: 'cancelled',
          bookedSeats: 9,
        },
        {
          dateIso: '2026-12-10',
          startTime: '10:00',
          status: 'open',
          bookedSeats: 5,
        },
      ],
    }).sessions;
    expect(getBookedCountsBySessionTime(sessions)).toEqual({
      '2026-12-08|10:00': 3,
      '2026-12-10|10:00': 5,
    });
    expect(getMaxBookedSeats(sessions)).toBe(5);
    expect(getMaxBookedSeats(undefined)).toBe(0);
  });

  const at = (startsAt: string, bookedSeats: number, status = 'open') => ({
    dateIso: startsAt.slice(0, 10),
    startTime: '10:00',
    startsAt,
    status,
    bookedSeats,
  });
  const now = new Date('2026-12-22T04:00:00.000Z');
  const saved = listing({
    status: 'published',
    sessions: [
      at('2026-12-21T03:00:00.000Z', 7),
      at('2026-12-22T03:00:00.000Z', 6),
      at('2026-12-23T03:00:00.000Z', 2),
      at('2026-12-20T03:00:00.000Z', 1, 'cancelled'),
    ],
  });

  it('counts only upcoming booked Seats of a Published Listing', () => {
    expect(getMaxBookedSeats(saved.sessions, 'published', now)).toBe(2);
    expect(getMaxBookedSeats(saved.sessions, 'paused', now)).toBe(7);
  });

  it('locks the past and running Sessions of a Published Listing only', () => {
    expect([...getStartedSessionKeys(saved, now)]).toEqual([
      '2026-12-21|10:00',
      '2026-12-22|10:00',
    ]);
    expect(
      getStartedSessionKeys({ ...saved, status: 'paused' }, now).size,
    ).toBe(0);
    expect(
      countSessionKeys(
        { '2026-12-21': ['10:00', '14:00'], '2026-12-23': ['10:00'] },
        getStartedSessionKeys(saved, now),
      ),
    ).toBe(1);
  });
});

describe('resolveInitialCancellationPolicy', () => {
  it('defaults to free cancellation', () => {
    expect(resolveInitialCancellationPolicy()).toBe('free_24h');
  });

  it('reads the policy code or the label text', () => {
    expect(
      resolveInitialCancellationPolicy(
        listing({
          cancellationPolicyCode: 'non_refundable',
          cancellationPolicy: '',
        }),
      ),
    ).toBe('non_refundable');
    expect(
      resolveInitialCancellationPolicy(
        listing({ cancellationPolicy: 'Non-refundable' }),
      ),
    ).toBe('non_refundable');
    expect(
      resolveInitialCancellationPolicy(
        listing({
          cancellationPolicyCode: 'reschedule_48h',
          cancellationPolicy: '',
        }),
      ),
    ).toBe('reschedule_48h');
    expect(
      resolveInitialCancellationPolicy(
        listing({
          cancellationPolicy:
            'Non-refundable. Reschedule by contacting the host at least 48 hours before session start.',
        }),
      ),
    ).toBe('reschedule_48h');
    expect(
      resolveInitialCancellationPolicy(
        listing({ cancellationPolicy: '24h free' }),
      ),
    ).toBe('free_24h');
  });
});

describe('buildListingSubmissionFields', () => {
  const base = {
    neighborhoodText: ' Ari ',
    category: 'Craft' as const,
    customCategoryLabel: '',
    tagline: '',
    hostName: '',
    defaultStudioName: 'Clay Studio',
    title: ' Pots ',
    parsedPrice: 850.4,
    youthAllowed: true,
    steps: [
      { title: ' ', description: '' },
      { title: 'Intro', description: '' },
    ],
    included: [' tea ', ' '],
    takeHome: ' ',
    goodToKnow: [' arrive early ', ''],
  };

  it('fills defaults and cleans lists', () => {
    const r = buildListingSubmissionFields(base);
    expect(r.cleanNeighborhood).toBe('Ari');
    expect(r.roundedPrice).toBe(850);
    expect(r.resolvedTagline).toBe('Hands-on craft workshop in Ari.');
    expect(r.resolvedYouthNote).toBe('50% off for ages 8–17');
    expect(r.cleanAbout).toEqual({
      intro: 'Join Clay Studio for a small-group Pots experience in Ari.',
      steps: [{ title: 'Intro', description: '' }],
      included: ['tea'],
      takeHome: undefined,
      goodToKnow: ['arrive early'],
    });
  });

  it('uses the custom category, Bangkok fallback and youth notes', () => {
    const r = buildListingSubmissionFields({
      ...base,
      neighborhoodText: ' ',
      category: 'Other',
      customCategoryLabel: ' Perfume ',
      parsedPrice: 0,
      tagline: ' Nice ',
    });
    expect(r.cleanNeighborhood).toBe('Bangkok');
    expect(r.cleanCustomCategoryLabel).toBe('Perfume');
    expect(r.resolvedTagline).toBe('Nice');
    expect(r.resolvedYouthNote).toBe('Free for ages 8–17');
    expect(
      buildListingSubmissionFields({ ...base, youthAllowed: false })
        .resolvedYouthNote,
    ).toBe('Adults only (18+)');
  });
});

describe('publish gating helpers', () => {
  it('allows free workshops to publish for every verification status', () => {
    for (const status of [
      undefined,
      'unverified',
      'pending',
      'rejected',
      'approved',
    ] as const) {
      expect(canPublishListing(0, status)).toBe(true);
      expect(canPublishListing(0.4, status)).toBe(true);
      expect(isPaidPublishBlocked(0, status)).toBe(false);
    }
  });

  it('blocks paid workshops from publishing unless approved', () => {
    for (const status of [
      undefined,
      'unverified',
      'pending',
      'rejected',
    ] as const) {
      expect(canPublishListing(850, status)).toBe(false);
      expect(isPaidPublishBlocked(850, status)).toBe(true);
      expect(isPaidPublishBlocked(1, status)).toBe(true);
    }

    expect(canPublishListing(850, 'approved')).toBe(true);
    expect(isPaidPublishBlocked(850, 'approved')).toBe(false);
  });

  it('does not flag invalid or negative prices as paid-blocked', () => {
    expect(canPublishListing(Number.NaN, 'unverified')).toBe(false);
    expect(canPublishListing(-10, 'approved')).toBe(false);
    expect(isPaidPublishBlocked(Number.NaN, 'unverified')).toBe(false);
    expect(isPaidPublishBlocked(-10, 'unverified')).toBe(false);
  });
});

describe('toListingFieldErrors', () => {
  it('maps each error key to its field name', () => {
    expect(
      toListingFieldErrors({
        images: 'a',
        title: 'b',
        customCategory: 'c',
        neighborhood: 'd',
        meetingPoint: 'e',
        price: 'f',
        slots: 'g',
        promptPayQr: 'h',
      }),
    ).toEqual({
      images: 'a',
      title: 'b',
      customCategoryLabel: 'c',
      neighborhood: 'd',
      meetingPoint: 'e',
      priceStr: 'f',
      sessionTimes: 'g',
      promptPayQr: 'h',
    });
  });

  it('leaves out fields without an error', () => {
    expect(toListingFieldErrors({ price: 'f' })).toEqual({ priceStr: 'f' });
    expect(toListingFieldErrors({})).toEqual({});
  });
});

describe('Listing form values', () => {
  const defaults = resolveListingFormDefaults(
    { name: 'Host' } as Parameters<typeof resolveListingFormDefaults>[0],
    null,
  );

  it('builds the defaults of a new Listing', () => {
    const values = buildNewListingFormValues(defaults);
    expect(values).toMatchObject({
      title: '',
      category: 'Craft',
      hostName: "Host's Studio",
      level: 'Beginner friendly',
      neighborhood: 'Ari',
      isOtherNeighborhood: false,
      customNeighborhood: '',
      priceStr: '850',
      youthAllowed: true,
      durationHours: 2,
      maxGroupSize: 8,
      cancellationPolicy: 'free_24h',
      sessionTimes: {},
      promptPayQr: null,
      takeHome: 'Your finished piece & printed studio guide',
    });
    expect(values.images).toHaveLength(1);
    expect(values.steps).toHaveLength(3);
  });

  it('opens Other for a neighborhood that is not a preset', () => {
    const values = buildListingFormValuesFromListing(
      listing({
        neighborhood: 'Silom Soi 3',
        images: [],
        about: {},
        category: 'Other',
        customCategoryLabel: 'Perfume',
        price: 0,
        slots: {},
      }),
    );
    expect(values).toMatchObject({
      isOtherNeighborhood: true,
      neighborhood: 'Silom Soi 3',
      customNeighborhood: 'Silom Soi 3',
      customCategoryLabel: 'Perfume',
      priceStr: '0',
      takeHome: '',
      level: 'Beginner friendly',
    });
    expect(values.included).toHaveLength(3);
  });
});

describe('editable session times of a Listing with no live Session', () => {
  it('are empty when every Session is Cancelled', () => {
    const result = extractEditableSessionTimes(
      listing({
        slots: {},
        sessions: [
          {
            dateIso: '2026-12-09',
            startTime: '09:00',
            status: 'cancelled',
            bookedSeats: 0,
          },
        ],
      }),
    );
    expect(result).toEqual({});
  });
});
