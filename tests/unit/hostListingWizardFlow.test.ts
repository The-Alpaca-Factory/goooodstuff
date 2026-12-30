import { describe, expect, it } from 'vitest';
import {
  getFlowSteps,
  getNextStepId,
  getPhaseProgress,
  getPrevStepId,
  resolveInitialWizardStep,
} from '../../src/components/host/wizard/wizardSteps';
import {
  MIN_LISTING_PHOTOS,
  VENUE_TBD_LABEL,
  buildNewWizardFormValues,
  buildWizardFormValuesFromListing,
  buildWizardSubmissionInput,
  validateWizardStep,
} from '../../src/utils/listingForm';
import { makeWorkshop } from './fixtures';

describe('16-step wizard flow progression', () => {
  it('includes all 16 steps for a new host without Studio', () => {
    const steps = getFlowSteps(true);
    expect(steps).toEqual([
      'categories',
      'host_info',
      'online_profiles',
      'about',
      'hosts',
      'meeting_point',
      'photos',
      'duration',
      'itinerary',
      'included',
      'dates',
      'pricing',
      'discounts',
      'payment',
      'preview',
      'published',
    ]);
    expect(getPrevStepId('categories', true)).toBeNull();
    expect(getNextStepId('categories', true)).toBe('host_info');
    expect(getNextStepId('online_profiles', true)).toBe('about');
    expect(getNextStepId('about', true)).toBe('hosts');
    expect(getNextStepId('hosts', true)).toBe('meeting_point');
    expect(getNextStepId('discounts', true)).toBe('payment');
    expect(getNextStepId('payment', true)).toBe('preview');
    expect(getNextStepId('preview', true)).toBe('published');
    expect(getNextStepId('published', true)).toBeNull();
  });

  it('skips host profile steps (13 steps) for a returning host with Studio', () => {
    const steps = getFlowSteps(false);
    expect(steps).toHaveLength(13);
    expect(steps[0]).toBe('about');
    expect(steps[steps.length - 1]).toBe('published');
    expect(getPrevStepId('about', false)).toBeNull();
    expect(getNextStepId('about', false)).toBe('hosts');
    expect(getPrevStepId('hosts', false)).toBe('about');
    expect(getNextStepId('hosts', false)).toBe('meeting_point');
    expect(getPrevStepId('meeting_point', false)).toBe('hosts');
  });

  it('resolves legacy ?step=1|2|3 and named step IDs', () => {
    expect(resolveInitialWizardStep('1', false)).toBe('about');
    expect(resolveInitialWizardStep('2', false)).toBe('dates');
    expect(resolveInitialWizardStep('3', false)).toBe('pricing');
    expect(resolveInitialWizardStep('hosts', false)).toBe('hosts');
    expect(resolveInitialWizardStep('preview', false)).toBe('preview');
    expect(resolveInitialWizardStep('categories', false)).toBe('about');
    expect(resolveInitialWizardStep('categories', true)).toBe('categories');
    expect(resolveInitialWizardStep(undefined, true)).toBe('categories');
    expect(resolveInitialWizardStep(null, false)).toBe('about');
    expect(resolveInitialWizardStep('unknown', false)).toBe('about');
  });

  it('computes 3-phase progress for new and returning hosts', () => {
    expect(getPhaseProgress('categories', true)).toEqual({
      info: 1 / 7,
      schedule: 0,
      pricing: 0,
    });

    expect(getPhaseProgress('about', false)).toEqual({
      info: 1 / 4,
      schedule: 0,
      pricing: 0,
    });

    expect(getPhaseProgress('hosts', false)).toEqual({
      info: 2 / 4,
      schedule: 0,
      pricing: 0,
    });

    expect(getPhaseProgress('meeting_point', false)).toEqual({
      info: 3 / 4,
      schedule: 0,
      pricing: 0,
    });

    expect(getPhaseProgress('photos', false)).toEqual({
      info: 1,
      schedule: 0,
      pricing: 0,
    });

    expect(getPhaseProgress('pricing', false)).toEqual({
      info: 1,
      schedule: 1,
      pricing: 1 / 4,
    });

    expect(getPhaseProgress('payment', false)).toEqual({
      info: 1,
      schedule: 1,
      pricing: 3 / 4,
    });

    expect(getPhaseProgress('preview', false)).toEqual({
      info: 1,
      schedule: 1,
      pricing: 1,
    });

    expect(getPhaseProgress('published', true)).toEqual({
      info: 1,
      schedule: 1,
      pricing: 1,
    });
  });
});

describe('validateWizardStep', () => {
  it('validates Phase 01 steps (categories, host_info, online_profiles)', () => {
    const base = buildNewWizardFormValues();

    expect(validateWizardStep('categories', base)).toHaveProperty('categories');
    expect(
      validateWizardStep('categories', { ...base, categories: ['Craft'] }),
    ).toEqual({});

    expect(validateWizardStep('host_info', base)).toHaveProperty('hostName');
    expect(
      validateWizardStep('host_info', { ...base, hostName: 'Pannika Studio' }),
    ).toEqual({});

    expect(
      validateWizardStep('online_profiles', {
        ...base,
        onlineProfiles: ['not-a-url'],
      }),
    ).toHaveProperty('onlineProfiles');
    expect(
      validateWizardStep('online_profiles', {
        ...base,
        onlineProfiles: ['https://instagram.com/pannika'],
      }),
    ).toEqual({});
  });

  it('validates Phase 02 steps including flexible venue and flexible dates', () => {
    const base = buildNewWizardFormValues();

    expect(validateWizardStep('about', base)).toMatchObject({
      title: expect.any(String),
      description: expect.any(String),
    });

    expect(
      validateWizardStep(
        'hosts',
        { ...base, hostIds: [] },
        {
          availableHostIds: ['owner'],
        },
      ),
    ).toHaveProperty('hostIds');
    expect(
      validateWizardStep(
        'hosts',
        { ...base, hostIds: ['owner'] },
        {
          availableHostIds: ['owner'],
        },
      ),
    ).toEqual({});

    expect(validateWizardStep('meeting_point', base)).toHaveProperty(
      'meetingPoint',
    );
    expect(
      validateWizardStep('meeting_point', {
        ...base,
        meetingPoint: 'Red building, Talat Noi, Bangkok',
      }),
    ).toEqual({});
    expect(
      validateWizardStep('meeting_point', { ...base, venueFlexible: true }),
    ).toEqual({});

    expect(MIN_LISTING_PHOTOS).toBe(3);
    expect(validateWizardStep('photos', base)).toHaveProperty('images');
    expect(
      validateWizardStep('photos', {
        ...base,
        images: [
          { url: 'https://img.test/1.jpg', alt: '1' },
          { url: 'https://img.test/2.jpg', alt: '2' },
        ],
      }),
    ).toHaveProperty('images');
    expect(
      validateWizardStep('photos', {
        ...base,
        images: [
          { url: 'https://img.test/1.jpg', alt: '1' },
          { url: 'https://img.test/2.jpg', alt: '2' },
          { url: 'https://img.test/3.jpg', alt: '3' },
        ],
      }),
    ).toEqual({});
    expect(
      validateWizardStep('duration', { ...base, durationHours: 0 }),
    ).toHaveProperty('durationHours');

    expect(validateWizardStep('dates', base)).toHaveProperty('sessionTimes');
    expect(
      validateWizardStep('dates', { ...base, datesFlexible: true }),
    ).toEqual({});
  });

  it('validates Phase 03 steps (pricing and optional discounts)', () => {
    const base = buildNewWizardFormValues();

    expect(
      validateWizardStep('pricing', { ...base, priceStr: '-10' }),
    ).toHaveProperty('priceStr');
    expect(
      validateWizardStep('pricing', { ...base, maxGroupSize: 0 }),
    ).toHaveProperty('maxGroupSize');
    expect(
      validateWizardStep('pricing', {
        ...base,
        priceStr: '2200',
        maxGroupSize: 4,
      }),
    ).toEqual({});

    expect(validateWizardStep('discounts', base)).toEqual({});
    expect(
      validateWizardStep('discounts', { ...base, earlyBirdPercentStr: '100' }),
    ).toHaveProperty('earlyBirdPercentStr');
    expect(
      validateWizardStep('discounts', { ...base, duoPriceStr: '-50' }),
    ).toHaveProperty('duoPriceStr');
    expect(
      validateWizardStep('discounts', {
        ...base,
        earlyBirdPercentStr: '15',
        duoPriceStr: '4000',
      }),
    ).toEqual({});

    expect(validateWizardStep('payment', { ...base, priceStr: '0' })).toEqual(
      {},
    );
    expect(
      validateWizardStep('payment', {
        ...base,
        priceStr: '950',
        promptPayQr: null,
      }),
    ).toHaveProperty('promptPayQr');
    expect(
      validateWizardStep('payment', {
        ...base,
        priceStr: '950',
        promptPayQr: { qrImageUrl: 'https://img.test/qr.png' },
      }),
    ).toEqual({});
  });
});

describe('buildWizardSubmissionInput for new wizard fields', () => {
  it('maps private_group pricingStyle, includedItems, venueFlexible, datesFlexible, and earlyBirdPercentStr', () => {
    const values = {
      ...buildNewWizardFormValues(),
      title: 'Ceramic Bowl Workshop',
      categories: ['Craft' as const],
      description: 'Make your own stoneware bowl.',
      venueFlexible: true,
      datesFlexible: true,
      sessionTimes: { '2099-05-01': ['10:00'] },
      includedItems: [
        { name: 'Clay & tools', description: 'Stoneware clay and glazes' },
      ],
      pricingStyle: 'private_group' as const,
      priceStr: '10000',
      maxGroupSize: 5,
      earlyBirdPercentStr: '10',
    };

    const draft = buildWizardSubmissionInput(values, 'paused');
    expect(draft.meetingPoint).toBe(VENUE_TBD_LABEL);
    expect(draft.slots).toEqual({});
    expect(draft.about.included).toEqual([
      'Clay & tools — Stoneware clay and glazes',
    ]);
    expect(draft.about.goodToKnow).toContain('Early bird: 10% off');
    expect(draft.pricingOptions).toEqual([
      {
        id: 'private-group',
        name: 'Private group',
        price: 10000,
        seatsPerUnit: 5,
      },
    ]);

    const published = buildWizardSubmissionInput(values, 'published');
    expect(published.slots).toEqual({ '2099-05-01': ['10:00'] });
  });

  it('maps duoPriceStr in per_guest mode and round-trips through buildWizardFormValuesFromListing', () => {
    const values = {
      ...buildNewWizardFormValues(),
      title: 'Matcha Lab',
      categories: ['Food & Drink' as const],
      description: 'Whisk ceremonial matcha.',
      pricingStyle: 'per_guest' as const,
      priceStr: '2200',
      duoPriceStr: '4000',
      earlyBirdPercentStr: '15',
    };

    const input = buildWizardSubmissionInput(values, 'paused');
    expect(input.pricingOptions).toEqual([
      {
        id: 'duo',
        name: 'Duo (2 guests)',
        price: 4000,
        seatsPerUnit: 2,
      },
    ]);

    const listing = makeWorkshop({
      ...input,
      cancellationPolicy: 'Non-refundable',
      cancellationPolicyCode: 'non_refundable',
    });
    const hydrated = buildWizardFormValuesFromListing(listing);
    expect(hydrated.duoPriceStr).toBe('4000');
    expect(hydrated.earlyBirdPercentStr).toBe('15');
    expect(hydrated.pricingStyle).toBe('per_guest');
  });
});
