import { afterAll, describe, expect, it } from 'vitest';
import { hostErrorText } from '../../src/i18n/hostText';
import { changeAppLanguage } from '../../src/i18n/i18n';
import th from '../../shared/i18n/locales/th/hostErrors';
import {
  MAX_PRICE_THB,
  buildNewWizardFormValues,
  createEmptyPricingOptionDraft,
  validateDraftListing,
  validatePublishListing,
  type ListingWizardValues,
} from '../../src/utils/listingForm';

const LIMIT = 'Enter a price of ฿1,000,000 or less.';

const single = (priceStr: string): ListingWizardValues => ({
  ...buildNewWizardFormValues(),
  pricingMode: 'single',
  priceStr,
});

const packages = (priceStr: string): ListingWizardValues => ({
  ...buildNewWizardFormValues(),
  pricingMode: 'packages',
  pricingOptions: [
    createEmptyPricingOptionDraft({ name: 'One', priceStr: '100' }),
    createEmptyPricingOptionDraft({ name: 'Group', priceStr }),
  ],
});

describe('Listing price limit', () => {
  afterAll(async () => {
    await changeAppLanguage('en');
  });

  it('is ฿1,000,000', () => {
    expect(MAX_PRICE_THB).toBe(1_000_000);
  });

  it.each([validateDraftListing, validatePublishListing])(
    'refuses a higher base price and Package Option price (%o)',
    (validate) => {
      const context = { studioVerificationStatus: 'approved' as const };
      expect(validate(single('1000001'), context).priceStr).toBe(LIMIT);
      expect(validate(packages('3000000000'), context).pricingOptions).toBe(
        LIMIT,
      );
      expect(validate(single('1000000'), context).priceStr).toBeUndefined();
      expect(
        validate(packages('1000000'), context).pricingOptions,
      ).toBeUndefined();
    },
  );

  it('shows the limit and the missing Studio in Thai', async () => {
    await changeAppLanguage('th');
    expect(hostErrorText(LIMIT)).toBe(
      th.priceLimit.replace('{{max}}', '1,000,000'),
    );
    expect(
      hostErrorText(
        'Complete Host onboarding to create your Studio before adding listings.',
      ),
    ).toBe(th.studioRequired);
  });
});
