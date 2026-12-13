import { describe, expect, it } from 'vitest';
import { formatHostListingError } from '../../src/services/hostListingsService';

describe('formatHostListingError', () => {
  it('clarifies that Host Verification gates paid workshops while free ฿0 workshops can publish immediately', () => {
    const msg = formatHostListingError(
      'Forbidden: studio must have approved Host Verification before publishing a paid listing (current status: unverified)',
    );
    expect(msg).toMatch(/Host Verification/i);
    expect(msg).toMatch(/paid/i);
    expect(msg).toMatch(/Free \(฿0\)/i);
    expect(msg).toMatch(/draft/i);
  });

  it('formats Static PromptPay QR errors', () => {
    expect(
      formatHostListingError('Paid listings require a Static PromptPay QR'),
    ).toMatch(/Static PromptPay QR/i);
  });
});
