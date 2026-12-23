import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bookingErrorText,
  durationText,
  knownBookingError,
  slipReasonText,
} from '../../src/components/booking/bookingText';
import i18n, { changeAppLanguage } from '../../src/i18n/i18n';
import '../../src/i18n/useBookingTranslation';
import type { BookingT } from '../../src/i18n/useBookingTranslation';

const t = i18n.getFixedT(null, ['booking', 'common']) as unknown as BookingT;

describe('booking errors and Slip Check reasons (#666)', () => {
  const full = 'Not enough seats left for this session (2 remaining)';

  it('keeps the English of a known message and hides an unknown one', () => {
    expect(bookingErrorText(t, full)).toBe(full);
    expect(bookingErrorText(t, 'relation "bookings" does not exist')).toBe(
      'Something went wrong. Please try again.',
    );
    expect(knownBookingError('TypeError: Failed to fetch', 'fallback')).toBe(
      'fallback',
    );
  });

  it('keeps the English amounts of a Slip Check reason', () => {
    expect(slipReasonText(t, 'Paid ฿400, expected ฿500')).toBe(
      'Paid ฿400, expected ฿500',
    );
    expect(slipReasonText(t, 'Paid a different amount, expected ฿500')).toBe(
      'Paid a different amount, expected ฿500',
    );
    expect(slipReasonText(t, 'Something new from the Worker')).toBeNull();
  });

  describe('in Thai', () => {
    beforeAll(() => changeAppLanguage('th'));
    afterAll(() => changeAppLanguage('en'));

    it('translates the message and the values in it', () => {
      expect(bookingErrorText(t, full)).toBe('ที่เหลือไม่พอสำหรับรอบนี้ (เหลือ 2 ที่)');
      expect(
        bookingErrorText(
          t,
          'Only upcoming bookings can be cancelled (current status: refunded)',
        ),
      ).toContain('คืนเงินแล้ว');
      expect(slipReasonText(t, 'Paid ฿400, expected ฿500')).toBe(
        'ยอดที่โอนคือ ฿400 แต่ยอดที่ต้องโอนคือ ฿500',
      );
      expect(durationText(t, '2 hrs')).toBe('2 ชม.');
      expect(durationText(t, '45 min')).toBe('45 นาที');
    });
  });
});
