// Push texts live here and not in the app messages, so only the push words reach the Worker (#669).
import type { Language } from '../shared/i18n/language';

const en = {
  slipToReview: 'Transfer Slip to review',
  newBookingHost: 'New booking confirmed',
  guestCancelledHost: 'A Guest cancelled',
  bookingConfirmed: 'Booking confirmed',
  slipRejected: 'Transfer Slip rejected',
  sessionCancelled: 'Session cancelled',
  refundSent: 'Refund sent',
  unnamedListing: 'your listing',
};

const th: typeof en = {
  slipToReview: 'มีสลิปโอนเงินรอตรวจสอบ',
  newBookingHost: 'มีการจองใหม่ที่ยืนยันแล้ว',
  guestCancelledHost: 'ผู้เข้าร่วมยกเลิกการจอง',
  bookingConfirmed: 'ยืนยันการจองแล้ว',
  slipRejected: 'สลิปโอนเงินไม่ผ่านการตรวจสอบ',
  sessionCancelled: 'รอบนี้ถูกยกเลิก',
  refundSent: 'คืนเงินแล้ว',
  unnamedListing: 'กิจกรรมของคุณ',
};

export const PUSH_TEXTS: Record<Language, typeof en> = { en, th };
