import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changeAppLanguage } from '../../src/i18n/i18n';
import { hostDurationLabel, hostErrorText } from '../../src/i18n/hostText';
import th from '../../shared/i18n/locales/th/hostErrors';
import {
  buildNewWizardFormValues,
  validatePublishListing,
} from '../../src/utils/listingForm';
import { getWalkInSeatError } from '../../src/utils/walkIn';
import type { Session } from '../../shared/types';

beforeAll(() => changeAppLanguage('th'));
afterAll(() => changeAppLanguage('en'));

describe('hostErrorText in Thai', () => {
  it('translates a known error and keeps its values', () => {
    expect(hostErrorText('Add at least 1 photo.')).toBe(th.addPhoto);
    expect(
      hostErrorText(
        'Cannot delete a session that already has 3 booked seat(s)',
      ),
    ).toBe(th.deleteBooked.replace('{{booked}}', '3'));
  });

  it.each([
    [
      'Cannot remove the session on Fri 25 Dec 2026 at 10:00 because it has a live booking. Your other changes are saved. Add the session back before you save again.',
      th.removeLive,
    ],
    [
      'Could not remove the session on Fri 25 Dec 2026 at 10:00. Your other changes are saved. Save again to try again.',
      th.removeFailed,
    ],
    [
      'Could not remove the session on Fri 25 Dec 2026 at 10:00. Saving again will not remove it, so the date stays. Your other changes are saved.',
      th.removeKept,
    ],
    [
      'Could not remove 2 sessions. Open the workshop again to check your dates.',
      th.removeSeveral,
    ],
  ])('translates a Session that was not removed: %s', (message, expected) => {
    expect(hostErrorText(message)).toBe(
      expected
        .replace('{{date}}', 'Fri 25 Dec 2026')
        .replace('{{time}}', '10:00')
        .replace('{{count}}', '2'),
    );
  });

  it('never shows an unknown message', () => {
    expect(hostErrorText('duplicate key value violates constraint')).toBe(
      th.general,
    );
    expect(hostErrorText('some database text', 'ลองใหม่')).toBe('ลองใหม่');
  });

  it.each([1, 2])(
    'knows the Walk-in seat error for %i seat(s) left',
    (left) => {
      const message = getWalkInSeatError(
        { remainingSeats: left } as Session,
        left + 1,
      )!;
      expect(hostErrorText(message)).not.toBe(th.general);
    },
  );

  it('knows every error of an empty Listing form', () => {
    const errors = Object.values(
      validatePublishListing(buildNewWizardFormValues(null)),
    ) as string[];
    expect(errors.length).toBeGreaterThan(0);
    for (const message of errors) {
      expect(hostErrorText(message), message).not.toBe(th.general);
    }
  });

  it.each([
    ['Session not found or access denied', th.sessionNotFound],
    ['Authentication required to add a walk-in guest', th.signInAgain],
    ['JWT expired', th.signInAgain],
    ['Auth session missing!', th.signInAgain],
    [
      'Forbidden: only the owning studio host can check in guests',
      th.permission,
    ],
    ['The object exceeded the maximum allowed size', th.imageType],
    ['TypeError: Failed to fetch', th.connection],
    ['This listing does not allow youth guests', th.youthNotAllowed],
  ])('says why for %s', (raw, expected) => {
    expect(hostErrorText(raw, 'fallback')).toBe(expected);
  });

  it('writes durations in Thai', () => {
    expect([0.5, 1, 2.5].map(hostDurationLabel)).toEqual([
      '30 นาที',
      '1 ชม.',
      '2.5 ชม.',
    ]);
  });
});
