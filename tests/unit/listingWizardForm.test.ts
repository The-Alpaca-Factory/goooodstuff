import { describe, expect, it } from 'vitest';
import type { StudioRow } from '../../src/lib/supabase';
import { toFormErrors } from '../../src/utils/tanstackForm';
import {
  buildNewWizardFormValues,
  buildWizardFormValuesFromListing,
  buildWizardSubmissionInput,
  canPublishWizardListing,
  createEmptyPricingOptionDraft,
  deriveTaglineFromDescription,
  deriveWizardPricingSummary,
  formatYouthNote,
  getFirstWizardErrorStep,
  hasStudioDefaultLocation,
  hasUpcomingSessionTime,
  isListingUsingStudioLocation,
  isYouthOptionRequired,
  isWizardPaidPublishBlocked,
  normalizeListingCategories,
  parsePricingOptionsDraft,
  parseYouthAgeRange,
  resolveEffectiveListingLocation,
  syncPrimaryCategory,
  TAGLINE_MAX_LENGTH,
  validateDraftListing,
  validatePublishListing,
  type ListingWizardValues,
} from '../../src/utils/listingForm';
import { makeWorkshop } from './fixtures';
import type { Session } from '../../shared/types';

const NOW = new Date('2026-12-10T00:00:00Z');

const STUDIO_WITH_LOCATION = {
  id: 's1',
  owner_id: 'u1',
  name: 'Ari Clay Studio',
  bio: 'Clay studio in Ari',
  primary_neighborhood: 'Ari',
  teaching_categories: ['Craft'],
  custom_categories: ['Wheel Throwing', 'Hand Building'],
  verification_status: 'approved',
  default_meeting_point: 'Soi Ari 4 North',
  default_meeting_note: 'Ring bell at wooden gate',
  default_google_maps_url: 'https://maps.app.goo.gl/ari-clay',
} as unknown as StudioRow;

const VALID_WIZARD_VALUES: ListingWizardValues = {
  images: [
    { url: 'https://img.test/cover.jpg', alt: 'Cover' },
    { url: 'https://img.test/second.jpg', alt: 'Second' },
    { url: 'https://img.test/third.jpg', alt: 'Third' },
  ],
  title: 'Morning Wheel Pottery',
  categories: ['Craft', 'Social'],
  customCategoriesText: 'Stoneware, Glazing',
  level: 'Beginner friendly',
  description: '✨ Hands-on clay session\nBring a friend!',
  takeHome: 'Two fired ceramic cups',
  youthAllowed: false,
  youthMinAgeStr: '',
  youthMaxAgeStr: '',
  highlights: ['All materials included', 'Drinks & snacks'],
  useStudioLocation: true,
  googleMapsUrl: '',
  meetingPoint: '',
  meetingNote: '',
  saveLocationAsStudioDefault: false,
  steps: [],
  included: [],
  goodToKnow: [],
  durationHours: 2.5,
  maxGroupSize: 8,
  sessionTimes: { '2026-12-20': ['10:00'] },
  scheduleConfig: { mode: 'fixed' },
  pricingMode: 'single',
  priceStr: '950',
  pricingOptions: [],
  cancellationPolicy: 'non_refundable',
  promptPayQr: { qrImageUrl: 'https://img.test/qr.png' },
  videoUrl: '',
  video: null,
  hostIds: ['owner'],
};

describe('deriveTaglineFromDescription', () => {
  it('collapses newlines and spaces while preserving Thai text and emojis', () => {
    const raw = '  ✨ ปั้นดินเผา\n\nวันเสาร์นี้   ที่อารีย์ 🎨  ';
    expect(deriveTaglineFromDescription(raw)).toBe(
      '✨ ปั้นดินเผา วันเสาร์นี้ ที่อารีย์ 🎨',
    );
  });

  it('caps at 140 characters without breaking surrogate-pair emojis', () => {
    const longText = `✨ ${'pottery '.repeat(25)}🎨`;
    const result = deriveTaglineFromDescription(longText);
    expect(result.length).toBeLessThanOrEqual(TAGLINE_MAX_LENGTH);
    expect(result.endsWith('…')).toBe(true);
    expect(result).not.toContain('\n');

    const emojiHeavy = '🎨'.repeat(150);
    const emojiResult = deriveTaglineFromDescription(emojiHeavy);
    expect(emojiResult.length).toBeLessThanOrEqual(TAGLINE_MAX_LENGTH);
    expect(emojiResult.endsWith('…')).toBe(true);
  });

  it('returns an empty string for whitespace-only descriptions', () => {
    expect(deriveTaglineFromDescription('  \n\t  ')).toBe('');
  });
});

describe('formatYouthNote and parseYouthAgeRange', () => {
  it('formats Adults only, min-max ranges, and open-ended min ages', () => {
    expect(formatYouthNote(false, 6, 12)).toBe('Adults only (18+)');
    expect(formatYouthNote(true, 6, 12)).toBe('Ages 6–12');
    expect(formatYouthNote(true, '0', '0')).toBe('Ages 0–0');
    expect(formatYouthNote(true, '8', '')).toBe('Ages 8+');
    expect(formatYouthNote(true, '', '')).toBe('Kids welcome');
  });

  it('parses age ranges back from new and legacy youth notes', () => {
    expect(parseYouthAgeRange('Ages 6–12')).toEqual({ minAge: 6, maxAge: 12 });
    expect(parseYouthAgeRange('Ages 8+')).toEqual({ minAge: 8, maxAge: null });
    expect(parseYouthAgeRange('50% off for ages 8–17')).toEqual({
      minAge: 8,
      maxAge: 17,
    });
    expect(parseYouthAgeRange('Adults only (18+)')).toEqual({
      minAge: null,
      maxAge: null,
    });
  });
});

describe('Studio location inheritance helpers', () => {
  it('detects whether the studio has a valid https default Google Maps link', () => {
    expect(hasStudioDefaultLocation(STUDIO_WITH_LOCATION)).toBe(true);
    expect(
      hasStudioDefaultLocation({ default_google_maps_url: 'http://maps.test' }),
    ).toBe(false);
    expect(hasStudioDefaultLocation(null)).toBe(false);
  });

  it('resolves studio default location vs pop-up override', () => {
    const inherited = resolveEffectiveListingLocation(
      {
        useStudioLocation: true,
        googleMapsUrl: '',
        meetingPoint: '',
        meetingNote: 'Gate code 123',
      },
      STUDIO_WITH_LOCATION,
    );
    expect(inherited).toEqual({
      neighborhood: 'Ari',
      meetingPoint: 'Soi Ari 4 North',
      meetingNote: 'Gate code 123',
      googleMapsUrl: 'https://maps.app.goo.gl/ari-clay',
    });

    const overridden = resolveEffectiveListingLocation(
      {
        useStudioLocation: false,
        googleMapsUrl: 'https://maps.app.goo.gl/popup-venue',
        meetingPoint: '',
        meetingNote: 'Pop-up cafe 2nd floor',
      },
      STUDIO_WITH_LOCATION,
    );
    expect(overridden).toEqual({
      neighborhood: 'Ari',
      meetingPoint: 'Pop-up cafe 2nd floor',
      meetingNote: 'Pop-up cafe 2nd floor',
      googleMapsUrl: 'https://maps.app.goo.gl/popup-venue',
    });

    const noStudio = resolveEffectiveListingLocation(
      {
        useStudioLocation: true,
        googleMapsUrl: 'https://maps.app.goo.gl/custom',
        meetingPoint: '',
        meetingNote: '',
      },
      null,
    );
    expect(noStudio.neighborhood).toBe('Bangkok');
    expect(noStudio.meetingPoint).toBe('Bangkok');
    expect(noStudio.googleMapsUrl).toBe('https://maps.app.goo.gl/custom');
  });

  it('checks whether an existing listing matches the studio default location', () => {
    expect(
      isListingUsingStudioLocation(
        {
          googleMapsUrl: 'https://maps.app.goo.gl/ari-clay',
          meetingPoint: 'Soi Ari 4 North',
        },
        STUDIO_WITH_LOCATION,
      ),
    ).toBe(true);
    expect(
      isListingUsingStudioLocation(
        {
          googleMapsUrl: 'https://maps.app.goo.gl/other',
          meetingPoint: 'Thonglor',
        },
        STUDIO_WITH_LOCATION,
      ),
    ).toBe(false);
  });
});

describe('validateDraftListing and validatePublishListing', () => {
  it('allows saving a draft with only a non-empty title', () => {
    const bareDraft = buildNewWizardFormValues(null);
    bareDraft.title = 'Draft title';
    expect(validateDraftListing(bareDraft)).toEqual({});
    expect(toFormErrors(validateDraftListing(bareDraft))).toBeUndefined();
  });

  it('rejects empty title and invalid entered URL/numbers on draft save', () => {
    const badDraft: ListingWizardValues = {
      ...buildNewWizardFormValues(null),
      title: '   ',
      useStudioLocation: false,
      googleMapsUrl: 'http://insecure.example.com',
      priceStr: '-50',
      durationHours: 0,
      maxGroupSize: 0,
      youthAllowed: true,
      youthMinAgeStr: '18',
      youthMaxAgeStr: '20',
    };
    const errors = validateDraftListing(badDraft);
    expect(errors.title).toBeDefined();
    expect(errors.googleMapsUrl).toBeDefined();
    expect(errors.priceStr).toBeDefined();
    expect(errors.durationHours).toBeDefined();
    expect(errors.maxGroupSize).toBeDefined();
    expect(errors.youthMinAgeStr).toBeDefined();
    expect(errors.youthMaxAgeStr).toBeDefined();
    expect(toFormErrors(errors)).toEqual({ fields: errors });

    const invertedAges = validateDraftListing({
      ...buildNewWizardFormValues(null),
      title: 'Kids clay',
      youthAllowed: true,
      youthMinAgeStr: '12',
      youthMaxAgeStr: '8',
    });
    expect(invertedAges.youthMaxAgeStr).toMatch(/at least/i);
  });

  it('accepts a complete paid listing when studio is approved and uses studio maps link', () => {
    const errors = validatePublishListing(VALID_WIZARD_VALUES, {
      studioVerificationStatus: 'approved',
      studioDefaultGoogleMapsUrl: STUDIO_WITH_LOCATION.default_google_maps_url,
      now: NOW,
    });
    expect(errors).toEqual({});
  });

  it('accepts a free listing for an unverified studio without PromptPay QR', () => {
    const freeValues: ListingWizardValues = {
      ...VALID_WIZARD_VALUES,
      priceStr: '0',
      promptPayQr: null,
      categories: [],
      customCategoriesText: 'Tufting',
    };
    const errors = validatePublishListing(freeValues, {
      studioVerificationStatus: 'unverified',
      studioDefaultGoogleMapsUrl: STUDIO_WITH_LOCATION.default_google_maps_url,
      now: NOW,
    });
    expect(errors).toEqual({});
  });

  it('enforces all publish requirements including upcoming sessions and kids ages', () => {
    const invalid: ListingWizardValues = {
      ...VALID_WIZARD_VALUES,
      images: [],
      title: '',
      categories: [],
      customCategoriesText: '  ',
      description: ' \n ',
      youthAllowed: true,
      youthMinAgeStr: '10',
      youthMaxAgeStr: '6',
      useStudioLocation: false,
      googleMapsUrl: 'not-a-url',
      sessionTimes: { '2026-12-01': ['10:00'] },
      priceStr: '500',
      promptPayQr: null,
    };
    const errors = validatePublishListing(invalid, {
      studioVerificationStatus: 'pending',
      studioDefaultGoogleMapsUrl: null,
      now: NOW,
    });
    expect(errors.images).toBeDefined();
    expect(errors.title).toBeDefined();
    expect(errors.categories).toBeDefined();
    expect(errors.description).toBeDefined();
    expect(errors.youthMaxAgeStr).toBeDefined();
    expect(errors.googleMapsUrl).toBeDefined();
    expect(errors.sessionTimes).toBeDefined();
    expect(errors.priceStr).toMatch(/verified/i);
    expect(errors.promptPayQr).toBeDefined();
    expect(getFirstWizardErrorStep(errors)).toBe(1);
  });

  it('requires minAge when youthAllowed is true on publish', () => {
    const errors = validatePublishListing(
      { ...VALID_WIZARD_VALUES, youthAllowed: true, youthMinAgeStr: '' },
      {
        studioVerificationStatus: 'approved',
        studioDefaultGoogleMapsUrl:
          STUDIO_WITH_LOCATION.default_google_maps_url,
        now: NOW,
      },
    );
    expect(errors.youthMinAgeStr).toBeDefined();
  });

  it('jumps to step 2 or step 3 for errors in later steps', () => {
    expect(getFirstWizardErrorStep({ sessionTimes: 'err' })).toBe(2);
    expect(getFirstWizardErrorStep({ priceStr: 'err', promptPayQr: 'x' })).toBe(
      2,
    );
    expect(getFirstWizardErrorStep({ promptPayQr: 'err' })).toBe(3);
    expect(getFirstWizardErrorStep({})).toBeNull();
  });

  it('detects upcoming vs past session times in Bangkok timezone', () => {
    expect(hasUpcomingSessionTime({ '2026-12-20': ['10:00'] }, NOW)).toBe(true);
    expect(hasUpcomingSessionTime({ '2026-12-09': ['18:00'] }, NOW)).toBe(
      false,
    );
    expect(hasUpcomingSessionTime({}, NOW)).toBe(false);
  });
});

describe('the upcoming Session rule on a saved Listing', () => {
  const past = {
    status: 'open' as const,
    startsAt: '2026-12-09T11:00:00.000Z',
    dateIso: '2026-12-09',
    startTime: '18:00',
  };
  const upcoming = {
    status: 'open' as const,
    startsAt: '2026-12-20T03:00:00.000Z',
  };
  const saved = (
    status: 'published' | 'paused',
    sessions: Array<{
      status: 'open' | 'full' | 'cancelled';
      startsAt: string;
    }>,
  ) => ({ status, sessions: sessions as Session[] });

  const sessionError = (
    savedListing: ReturnType<typeof saved> | undefined,
    sessionTimes: Record<string, string[]> = {},
    now = NOW,
  ) =>
    validatePublishListing(
      { ...VALID_WIZARD_VALUES, sessionTimes },
      {
        studioVerificationStatus: 'approved',
        studioDefaultGoogleMapsUrl:
          STUDIO_WITH_LOCATION.default_google_maps_url,
        savedListing,
        now,
      },
    ).sessionTimes;

  it.each([
    ['only past Sessions', [past]],
    ['no Sessions', []],
    [
      'only Cancelled Sessions',
      [{ ...upcoming, status: 'cancelled' as const }],
    ],
  ])('is off for a Published Listing with %s', (_, sessions) => {
    expect(sessionError(saved('published', sessions))).toBeUndefined();
  });

  it('refuses a new time that has passed, also on a first publish', () => {
    const passed = { '2026-12-09': ['18:00'], '2026-12-20': ['10:00'] };
    const message =
      '18:00 on Wed 9 Dec 2026 has already passed. Remove it to save.';
    expect(sessionError(saved('published', [upcoming]), passed)).toBe(message);
    expect(sessionError(saved('paused', []), passed)).toBe(message);
    expect(sessionError(undefined, passed)).toBe(message);
  });

  it('allows a saved time that has started since', () => {
    for (const status of ['published', 'paused'] as const) {
      expect(
        sessionError(saved(status, [past]), {
          '2026-12-09': ['18:00'],
          '2026-12-20': ['10:00'],
        }),
      ).toBeUndefined();
    }
  });

  it.each(['open', 'full'] as const)(
    'refuses removing the last upcoming %s Session',
    (status) => {
      const listing = saved('published', [past, { ...upcoming, status }]);
      expect(sessionError(listing)).toBeDefined();
      expect(
        sessionError(listing, { '2026-12-20': ['10:00'] }),
      ).toBeUndefined();
    },
  );

  it('still applies to a first publish', () => {
    expect(sessionError(undefined)).toBeDefined();
    expect(sessionError(saved('paused', [past]))).toBeDefined();
    expect(sessionError(saved('paused', []))).toBeDefined();
  });

  it('is judged at the time of the save', () => {
    const listing = saved('published', [upcoming]);
    const start = Date.parse(upcoming.startsAt);
    expect(sessionError(listing, {}, new Date(start))).toBeDefined();
    expect(sessionError(listing, {}, new Date(start + 1))).toBeUndefined();
  });

  it('keeps the other publish checks', () => {
    const errors = validatePublishListing(
      { ...VALID_WIZARD_VALUES, title: '', sessionTimes: {} },
      {
        studioVerificationStatus: 'approved',
        studioDefaultGoogleMapsUrl:
          STUDIO_WITH_LOCATION.default_google_maps_url,
        savedListing: saved('published', [past]),
        now: NOW,
      },
    );
    expect(Object.keys(errors)).toEqual(['title']);
  });
});

describe('Wizard form builders and submission payload', () => {
  it('starts new listings empty with ฿0, 0 sessions, and single studio category pre-selection', () => {
    const singleCat = buildNewWizardFormValues(STUDIO_WITH_LOCATION);
    expect(singleCat.images).toEqual([]);
    expect(singleCat.categories).toEqual(['Craft']);
    expect(singleCat.sessionTimes).toEqual({});
    expect(singleCat.scheduleConfig).toEqual({ mode: 'fixed' });
    expect(singleCat.priceStr).toBe('0');
    expect(singleCat.pricingMode).toBe('single');
    expect(singleCat.pricingOptions).toEqual([]);
    expect(singleCat.cancellationPolicy).toBe('non_refundable');
    expect(singleCat.youthAllowed).toBe(false);
    expect(singleCat.useStudioLocation).toBe(true);
    expect(singleCat.steps).toEqual([]);

    const multiCat = buildNewWizardFormValues({
      ...STUDIO_WITH_LOCATION,
      teaching_categories: ['Craft', 'Food'],
      default_google_maps_url: null,
    });
    expect(multiCat.categories).toEqual([]);
    expect(multiCat.useStudioLocation).toBe(false);
    expect(multiCat.saveLocationAsStudioDefault).toBe(true);
  });

  it('requires the youth option only when Kids is picked', () => {
    expect(isYouthOptionRequired(['Craft', 'Kids'])).toBe(true);
    expect(isYouthOptionRequired(['Craft'])).toBe(false);
    expect(isYouthOptionRequired([])).toBe(false);
  });

  it('turns the youth option on when Kids is the only Studio category', () => {
    const onlyKids = buildNewWizardFormValues({
      ...STUDIO_WITH_LOCATION,
      teaching_categories: ['Kids'],
    });
    expect(onlyKids.categories).toEqual(['Kids']);
    expect(onlyKids.youthAllowed).toBe(true);

    const kidsAndCraft = buildNewWizardFormValues({
      ...STUDIO_WITH_LOCATION,
      teaching_categories: ['Craft', 'Kids'],
    });
    expect(kidsAndCraft.categories).toEqual([]);
    expect(kidsAndCraft.youthAllowed).toBe(false);
  });

  it('turns the youth option on for a stored Kids Listing that has it off', () => {
    const restored = buildWizardFormValuesFromListing(
      makeWorkshop({
        category: 'Craft',
        categories: ['Craft', 'Kids'],
        youthAllowed: false,
      }),
    );
    expect(restored.youthAllowed).toBe(true);
    expect(
      buildWizardFormValuesFromListing(
        makeWorkshop({ category: 'Kids', youthAllowed: false }),
      ).youthAllowed,
    ).toBe(true);
    expect(
      buildWizardFormValuesFromListing(
        makeWorkshop({ category: 'Craft', youthAllowed: false }),
      ).youthAllowed,
    ).toBe(false);
  });

  it('refuses to publish a Kids Listing without a valid age range', () => {
    const values: ListingWizardValues = {
      ...VALID_WIZARD_VALUES,
      categories: ['Kids'],
      youthAllowed: true,
    };
    expect(validatePublishListing(values).youthMinAgeStr).toBeDefined();
    expect(
      validatePublishListing({ ...values, youthMinAgeStr: '18' })
        .youthMinAgeStr,
    ).toBeDefined();
    expect(
      validatePublishListing({
        ...values,
        youthMinAgeStr: '9',
        youthMaxAgeStr: '6',
      }).youthMaxAgeStr,
    ).toBeDefined();
  });

  it('preserves line breaks, emojis, flat youth price, and legacy lists on submission', () => {
    const values: ListingWizardValues = {
      ...VALID_WIZARD_VALUES,
      youthAllowed: true,
      youthMinAgeStr: '7',
      youthMaxAgeStr: '12',
      steps: [{ title: 'Step 1', description: 'Legacy step' }],
      included: ['Tea'],
      goodToKnow: ['Wear apron'],
    };
    const input = buildWizardSubmissionInput(
      values,
      'published',
      STUDIO_WITH_LOCATION,
    );
    expect(input.category).toBe('Craft');
    expect(input.categories).toEqual(['Craft', 'Social']);
    expect(input.customCategories).toEqual(['Stoneware', 'Glazing']);
    expect(input.customCategoryLabel).toBeUndefined();
    expect(input.about.intro).toBe('✨ Hands-on clay session\nBring a friend!');
    expect(input.about.takeHome).toBe('Two fired ceramic cups');
    expect(input.about.steps).toEqual([
      { title: 'Step 1', description: 'Legacy step' },
    ]);
    expect(input.tagline).toBe('✨ Hands-on clay session Bring a friend!');
    expect(input.youthAllowed).toBe(true);
    expect(input.youthPrice).toBe(950);
    expect(input.youthNote).toBe('Ages 7–12');
    expect(input.googleMapsUrl).toBe('https://maps.app.goo.gl/ari-clay');
    expect(input.neighborhood).toBe('Ari');
    expect(input.meetingPoint).toBe('Soi Ari 4 North');
    expect(input.highlights).toEqual([
      'All materials included',
      'Drinks & snacks',
    ]);
  });

  it('syncs Other + customCategoryLabel when no preset category is selected', () => {
    expect(
      syncPrimaryCategory(normalizeListingCategories(['Invalid']), [
        'Tufting',
        'Rugs',
      ]),
    ).toEqual({
      category: 'Other',
      customCategoryLabel: 'Tufting',
    });
  });

  it('round-trips a 0-photo draft listing without injecting stock images', () => {
    const draft = makeWorkshop({
      id: 'l1',
      slug: 'my-draft',
      title: 'My Draft',
      tagline: '',
      category: 'Other',
      customCategoryLabel: 'Tufting',
      customCategories: ['Tufting'],
      neighborhood: 'Ari',
      meetingPoint: 'Ari',
      price: 0,
      youthPrice: 0,
      youthAllowed: true,
      youthNote: 'Ages 8+',
      durationHours: 2,
      maxGroupSize: 6,
      slots: {},
      images: [],
      about: {
        intro: 'Line 1\nLine 2',
        steps: [],
        included: [],
        goodToKnow: [],
      },
      reviews: [],
      cancellationPolicy: 'Free cancellation up to 24 hours before',
      status: 'paused',
    });

    const restored = buildWizardFormValuesFromListing(
      draft,
      STUDIO_WITH_LOCATION,
    );
    expect(restored.images).toEqual([]);
    expect(restored.categories).toEqual([]);
    expect(restored.customCategoriesText).toBe('Tufting');
    expect(restored.description).toBe('Line 1\nLine 2');
    expect(restored.youthMinAgeStr).toBe('8');
    expect(restored.youthMaxAgeStr).toBe('');
    expect(restored.scheduleConfig).toEqual({ mode: 'fixed' });
  });
});

describe('duration, capacity, and scheduleConfig wizard validation & mapping', () => {
  it('supports 30-min (0.5h) to 8h durations in 30-min steps and 1 to 30 seats', () => {
    for (const durationHours of [0.5, 1, 2.5, 6, 8]) {
      for (const maxGroupSize of [1, 8, 30]) {
        expect(
          validateDraftListing({
            ...VALID_WIZARD_VALUES,
            durationHours,
            maxGroupSize,
          }),
        ).toEqual({});
      }
    }

    const tooShort = validateDraftListing({
      ...VALID_WIZARD_VALUES,
      durationHours: 0.25,
      maxGroupSize: 0,
    });
    expect(tooShort.durationHours).toBeDefined();
    expect(tooShort.maxGroupSize).toBeDefined();

    const tooLong = validatePublishListing(
      {
        ...VALID_WIZARD_VALUES,
        durationHours: 8.5,
        maxGroupSize: 31,
      },
      {
        studioVerificationStatus: 'approved',
        studioDefaultGoogleMapsUrl:
          STUDIO_WITH_LOCATION.default_google_maps_url,
        now: NOW,
      },
    );
    expect(tooLong.durationHours).toBeDefined();
    expect(tooLong.maxGroupSize).toBeDefined();
  });

  it('restores and submits weekly and monthly scheduleConfig accurately', () => {
    const weeklyListing = makeWorkshop({
      id: 'l2',
      slug: 'weekly-clay',
      title: 'Weekly Clay',
      tagline: '',
      category: 'Craft',
      categories: ['Craft'],
      neighborhood: 'Ari',
      meetingPoint: 'Ari',
      price: 0,
      youthPrice: 0,
      youthAllowed: false,
      youthNote: '',
      durationHours: 2,
      maxGroupSize: 6,
      slots: { '2026-12-20': ['10:00'] },
      scheduleConfig: {
        mode: 'weekly',
        daysOfWeek: [2, 4, 6],
        times: ['10:00', '14:00'],
        windowPreset: '4w',
      },
      images: [],
      about: { intro: 'Hi', steps: [], included: [], goodToKnow: [] },
      reviews: [],
      cancellationPolicy: 'Free',
      status: 'paused',
    });

    const restored = buildWizardFormValuesFromListing(
      weeklyListing,
      STUDIO_WITH_LOCATION,
    );
    expect(restored.scheduleConfig.mode).toBe('weekly');
    expect(restored.scheduleConfig.daysOfWeek).toEqual([2, 4, 6]);
    expect(restored.scheduleConfig.times).toEqual(['10:00', '14:00']);
    expect(restored.scheduleConfig.windowPreset).toBe('4w');

    const payload = buildWizardSubmissionInput(
      restored,
      'paused',
      STUDIO_WITH_LOCATION,
    );
    expect(payload.scheduleConfig).toMatchObject({
      mode: 'weekly',
      daysOfWeek: [2, 4, 6],
      times: ['10:00', '14:00'],
      windowPreset: '4w',
      capacity: 6,
    });
  });
});

describe('package pricing options, paid gate, and non-refundable policy', () => {
  it('validates 1–6 package options, required names, non-negative prices, and 1–10 seats per unit', () => {
    expect(parsePricingOptionsDraft([]).error).toMatch(/at least 1/i);
    expect(
      parsePricingOptionsDraft(
        Array.from({ length: 7 }, (_, i) =>
          createEmptyPricingOptionDraft({
            id: `p-${i}`,
            name: `Tier ${i + 1}`,
            priceStr: '500',
          }),
        ),
      ).error,
    ).toMatch(/up to 6/i);
    expect(
      parsePricingOptionsDraft([
        createEmptyPricingOptionDraft({ name: '  ', priceStr: '500' }),
      ]).error,
    ).toMatch(/name/i);
    expect(
      parsePricingOptionsDraft([
        createEmptyPricingOptionDraft({ name: 'Solo', priceStr: '-10' }),
      ]).error,
    ).toMatch(/price/i);
    expect(
      parsePricingOptionsDraft([
        createEmptyPricingOptionDraft({
          name: 'Group',
          priceStr: '1000',
          seatsPerUnit: 11,
        }),
      ]).error,
    ).toMatch(/1 to 10/i);
  });

  it('derives min(option.price) and treats mixed free + paid tiers as paid for publish gating', () => {
    const mixedValues: ListingWizardValues = {
      ...VALID_WIZARD_VALUES,
      pricingMode: 'packages',
      priceStr: '0',
      pricingOptions: [
        createEmptyPricingOptionDraft({
          id: 'trial',
          name: 'Free Trial Seat',
          priceStr: '0',
          seatsPerUnit: 1,
        }),
        createEmptyPricingOptionDraft({
          id: 'buddy',
          name: 'Buddy Pack (2 people)',
          priceStr: '2400',
          seatsPerUnit: 2,
          description: 'Includes 2 frames',
        }),
      ],
      promptPayQr: null,
    };

    const summary = deriveWizardPricingSummary(mixedValues);
    expect(summary.basePrice).toBe(0);
    expect(summary.maxPrice).toBe(2400);
    expect(summary.isPaidListing).toBe(true);
    expect(summary.isFreeListing).toBe(false);

    expect(isWizardPaidPublishBlocked(mixedValues, 'unverified')).toBe(true);
    expect(canPublishWizardListing(mixedValues, 'unverified')).toBe(false);
    expect(canPublishWizardListing(mixedValues, 'approved')).toBe(true);

    const unverifiedErrors = validatePublishListing(mixedValues, {
      studioVerificationStatus: 'unverified',
      studioDefaultGoogleMapsUrl: STUDIO_WITH_LOCATION.default_google_maps_url,
      now: NOW,
    });
    expect(unverifiedErrors.pricingOptions).toMatch(/verified/i);
    expect(unverifiedErrors.promptPayQr).toBeDefined();
    expect(getFirstWizardErrorStep(unverifiedErrors)).toBe(2);

    const approvedWithQrErrors = validatePublishListing(
      {
        ...mixedValues,
        promptPayQr: { qrImageUrl: 'https://img.test/qr.png' },
      },
      {
        studioVerificationStatus: 'approved',
        studioDefaultGoogleMapsUrl:
          STUDIO_WITH_LOCATION.default_google_maps_url,
        now: NOW,
      },
    );
    expect(approvedWithQrErrors).toEqual({});

    const submission = buildWizardSubmissionInput(
      {
        ...mixedValues,
        promptPayQr: { qrImageUrl: 'https://img.test/qr.png' },
      },
      'published',
      STUDIO_WITH_LOCATION,
    );
    expect(submission.price).toBe(0);
    expect(submission.pricingOptions).toEqual([
      { id: 'trial', name: 'Free Trial Seat', price: 0, seatsPerUnit: 1 },
      {
        id: 'buddy',
        name: 'Buddy Pack (2 people)',
        price: 2400,
        seatsPerUnit: 2,
        description: 'Includes 2 frames',
      },
    ]);
    expect(submission.promptPayQr).toEqual({
      qrImageUrl: 'https://img.test/qr.png',
    });
  });

  it('allows free package options for unverified studios and clears options when switching back to single price', () => {
    const freePkgValues: ListingWizardValues = {
      ...VALID_WIZARD_VALUES,
      pricingMode: 'packages',
      pricingOptions: [
        createEmptyPricingOptionDraft({
          id: 'solo',
          name: 'Solo Free Spot',
          priceStr: '0',
          seatsPerUnit: 1,
        }),
        createEmptyPricingOptionDraft({
          id: 'pair',
          name: 'Pair Free Spot',
          priceStr: '0',
          seatsPerUnit: 2,
        }),
      ],
      promptPayQr: null,
    };

    expect(isWizardPaidPublishBlocked(freePkgValues, 'unverified')).toBe(false);
    expect(
      validatePublishListing(freePkgValues, {
        studioVerificationStatus: 'unverified',
        studioDefaultGoogleMapsUrl:
          STUDIO_WITH_LOCATION.default_google_maps_url,
        now: NOW,
      }),
    ).toEqual({});

    const listingWithPackages = makeWorkshop({
      id: 'l-pkg',
      slug: 'perfume-lab',
      title: 'Perfume Lab',
      tagline: '',
      category: 'Craft',
      categories: ['Craft'],
      neighborhood: 'Ari',
      meetingPoint: 'Ari',
      price: 1290,
      youthPrice: 1290,
      youthAllowed: false,
      youthNote: '',
      durationHours: 2,
      maxGroupSize: 8,
      slots: { '2026-12-20': ['10:00'] },
      pricingOptions: [
        { id: '30ml', name: '30 ml Perfume', price: 1290, seatsPerUnit: 1 },
        {
          id: 'buddy',
          name: 'Buddy Pack',
          price: 2400,
          seatsPerUnit: 2,
          description: 'For 2 people',
        },
      ],
      images: [{ url: 'https://img.test/a.jpg', alt: 'A' }],
      about: { intro: 'Hi', steps: [], included: [], goodToKnow: [] },
      reviews: [],
      cancellationPolicy: 'Non-refundable. Reschedule...',
      cancellationPolicyCode: 'reschedule_48h',
      status: 'published',
    });

    const restored = buildWizardFormValuesFromListing(
      listingWithPackages,
      STUDIO_WITH_LOCATION,
    );
    expect(restored.pricingMode).toBe('packages');
    expect(restored.pricingOptions).toHaveLength(2);
    expect(restored.cancellationPolicy).toBe('reschedule_48h');

    const switchedToSingle = buildWizardSubmissionInput(
      { ...restored, pricingMode: 'single', priceStr: '1500' },
      'published',
      STUDIO_WITH_LOCATION,
    );
    expect(switchedToSingle.price).toBe(1500);
    expect(switchedToSingle.pricingOptions).toEqual([]);
  });
});
