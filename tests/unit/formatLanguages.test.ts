import { afterEach, describe, expect, it } from 'vitest';
import {
  formatAdultUnit,
  formatClockTime,
  formatFreeWithZero,
  formatFromFree,
  formatPriceEach,
  formatDateShort,
  formatDatesTba,
  formatDayMonth,
  formatFromPrice,
  formatListingPriceLabel,
  formatLongDate,
  formatMonthTitle,
  formatPartySummary,
  formatPrice,
  formatReviewDate,
  formatSessionBadge,
  formatStudioTimestamp,
  formatWeekday,
  getListingPriceSubtext,
} from '../../shared/utils/format';
import { formatRelativeTime } from '../../src/utils/notificationText';
import { formatSavedCopyLabel } from '../../src/utils/offlineCopy';

const WEEK = [
  ['2026-12-20', 'Sun', 'อา.'],
  ['2026-12-21', 'Mon', 'จ.'],
  ['2026-12-22', 'Tue', 'อ.'],
  ['2026-12-23', 'Wed', 'พ.'],
  ['2026-12-24', 'Thu', 'พฤ.'],
  ['2026-12-25', 'Fri', 'ศ.'],
  ['2026-12-26', 'Sat', 'ส.'],
] as const;

const MONTHS = [
  ['Jan', 'January', 'ม.ค.', 'มกราคม'],
  ['Feb', 'February', 'ก.พ.', 'กุมภาพันธ์'],
  ['Mar', 'March', 'มี.ค.', 'มีนาคม'],
  ['Apr', 'April', 'เม.ย.', 'เมษายน'],
  ['May', 'May', 'พ.ค.', 'พฤษภาคม'],
  ['Jun', 'June', 'มิ.ย.', 'มิถุนายน'],
  ['Jul', 'July', 'ก.ค.', 'กรกฎาคม'],
  ['Aug', 'August', 'ส.ค.', 'สิงหาคม'],
  ['Sep', 'September', 'ก.ย.', 'กันยายน'],
  ['Oct', 'October', 'ต.ค.', 'ตุลาคม'],
  ['Nov', 'November', 'พ.ย.', 'พฤศจิกายน'],
  ['Dec', 'December', 'ธ.ค.', 'ธันวาคม'],
] as const;

describe('day and month names', () => {
  it.each(WEEK)('names the day of %s', (iso, en, th) => {
    const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
    expect(formatWeekday(day, 'en')).toBe(en);
    expect(formatWeekday(day, 'th')).toBe(th);
    expect(formatSessionBadge(iso, '14:30', 'en')).toBe(`${en} 14:30`);
    expect(formatSessionBadge(iso, '14:30', 'th')).toBe(`${th} 14:30`);
  });

  it.each(MONTHS.map((names, index) => [index, ...names] as const))(
    'names month %s',
    (index, short, long, thShort, thLong) => {
      const iso = `2026-${String(index + 1).padStart(2, '0')}-05`;
      expect(formatDateShort(iso, 'en')).toContain(` 5 ${short} 2026`);
      expect(formatDateShort(iso, 'th')).toContain(` 5 ${thShort} 2569`);
      expect(formatMonthTitle(2026, index, 'en')).toBe(`${long} 2026`);
      expect(formatMonthTitle(2026, index, 'th')).toBe(`${thLong} 2569`);
    },
  );
});

describe('dates', () => {
  it('uses the Buddhist Era year in Thai', () => {
    expect(formatDateShort('2026-12-23', 'en')).toBe('Wed 23 Dec 2026');
    expect(formatDateShort('2026-12-23', 'th')).toBe('พ. 23 ธ.ค. 2569');
    expect(formatDayMonth('2026-12-23', 'en')).toBe('Wed 23 Dec');
    expect(formatDayMonth('2026-12-23', 'th')).toBe('พ. 23 ธ.ค.');
    expect(formatLongDate(2026, 11, 23, 'en')).toBe('December 23, 2026');
    expect(formatLongDate(2026, 11, 23, 'th')).toBe('23 ธันวาคม 2569');
  });

  it('keeps text that is not a date', () => {
    expect(formatDateShort('nope', 'th')).toBe('nope');
    expect(formatDayMonth('nope', 'th')).toBe('nope');
    expect(formatSessionBadge('nope', '14:00', 'th')).toBe('14:00');
    expect(formatReviewDate('nope', 'th')).toBe('');
    expect(formatStudioTimestamp(null, 'th')).toBe('—');
    expect(formatDatesTba('en')).toBe('Dates TBA');
    expect(formatDatesTba('th')).toBe('รอกำหนดวัน');
  });
});

// 17:05 UTC on New Year's Eve is 00:05 on 1 January in Bangkok
describe.each([
  'UTC',
  'America/Los_Angeles',
  'Pacific/Kiritimati',
  'Asia/Bangkok',
])('with the device in %s', (zone) => {
  const original = process.env.TZ;
  afterEach(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  it('shows Bangkok dates and times', () => {
    process.env.TZ = zone;
    const instant = '2026-12-31T17:05:00Z';
    expect(formatClockTime(instant)).toBe('00:05');
    expect(formatReviewDate(instant, 'en')).toBe('Fri 1 Jan 2027');
    expect(formatReviewDate(instant, 'th')).toBe('ศ. 1 ม.ค. 2570');
    expect(formatStudioTimestamp(instant, 'en')).toBe('Fri 1 Jan 2027, 00:05');
    expect(formatStudioTimestamp(instant, 'th')).toBe('ศ. 1 ม.ค. 2570, 00:05');
    expect(formatDateShort('2026-12-31', 'th')).toBe('พฤ. 31 ธ.ค. 2569');
  });
});

describe('prices', () => {
  const option = { id: 'o', name: 'Pass', price: 900, seatsPerUnit: 1 };
  const varied = [option, { ...option, id: 'p', price: 1200 }];

  it('keeps ฿ and Western digits in both languages', () => {
    expect(formatPrice(1200, 'en')).toBe('฿1,200');
    expect(formatPrice(1200, 'th')).toBe('฿1,200');
    expect(formatPrice(0, 'en')).toBe('Free');
    expect(formatPrice(0, 'th')).toBe('ฟรี');
  });

  it('words a lowest price', () => {
    expect(formatFromPrice(900, 'en')).toBe('From ฿900');
    expect(formatFromPrice(900, 'th')).toBe('เริ่มต้น ฿900');
    expect(formatFromPrice(0, 'th')).toBe('เริ่มต้น ฿0');
    const listing = { price: 900, pricingOptions: varied };
    expect(formatListingPriceLabel(listing, 'en')).toBe('From ฿900');
    expect(formatListingPriceLabel(listing, 'th')).toBe('เริ่มต้น ฿900');
    expect(formatListingPriceLabel({ price: 0 }, 'th')).toBe('ฟรี');
  });

  it('words a free price with its amount', () => {
    expect(formatFreeWithZero('en')).toBe('Free (฿0)');
    expect(formatFreeWithZero('th')).toBe('ฟรี (฿0)');
    expect(formatFromFree('en')).toBe('From Free (฿0)');
    expect(formatFromFree('th')).toBe('เริ่มต้น ฟรี (฿0)');
  });

  it('words a price for each person', () => {
    expect(formatPriceEach(1200, 'en')).toBe('฿1,200 each');
    expect(formatPriceEach(1200, 'th')).toBe('คนละ ฿1,200');
    expect(formatAdultUnit('en')).toBe('/ adult');
    expect(formatAdultUnit('th')).toBe('/ ผู้ใหญ่');
  });

  it.each([
    [undefined, 'per person', 'ต่อคน'],
    [varied, 'package options', 'มีหลายแพ็กเกจ'],
    [[{ ...option, seatsPerUnit: 4 }], 'per package', 'ต่อแพ็กเกจ'],
  ])('words the unit under a price', (pricingOptions, en, th) => {
    expect(getListingPriceSubtext({ pricingOptions }, 'en')).toBe(en);
    expect(getListingPriceSubtext({ pricingOptions }, 'th')).toBe(th);
  });
});

describe('party summary', () => {
  it.each([
    [1, 0, '1 Adult', 'ผู้ใหญ่ 1 คน'],
    [2, 1, '2 Adults, 1 Youth', 'ผู้ใหญ่ 2 คน, เด็ก 1 คน'],
    [0, 3, '3 Youths', 'เด็ก 3 คน'],
    [0, 0, '1 Adult', 'ผู้ใหญ่ 1 คน'],
  ])('%s adults, %s youths', (adults, youths, en, th) => {
    expect(formatPartySummary({ adults, youths }, 'en')).toBe(en);
    expect(formatPartySummary({ adults, youths }, 'th')).toBe(th);
  });
});

describe('relative times and saved copies', () => {
  const now = new Date('2026-12-20T08:00:00Z');

  it.each([
    ['2026-12-20T07:59:40Z', 'Just now', 'เมื่อสักครู่'],
    ['2026-12-20T07:55:00Z', '5 min ago', '5 นาทีที่แล้ว'],
    ['2026-12-20T05:00:00Z', '3 h ago', '3 ชม. ที่แล้ว'],
    ['2026-12-18T08:00:00Z', '2 d ago', '2 วันที่แล้ว'],
    ['2026-12-01T08:00:00Z', 'Tue 1 Dec 2026', 'อ. 1 ธ.ค. 2569'],
  ])('words %s', (iso, en, th) => {
    expect(formatRelativeTime(iso, 'en', now)).toBe(en);
    expect(formatRelativeTime(iso, 'th', now)).toBe(th);
  });

  it.each([
    ['2026-12-20T07:32:00Z', '14:32', '14:32'],
    ['2026-12-18T07:32:00Z', '18 Dec, 14:32', '18 ธ.ค., 14:32'],
    ['2026-09-05T07:32:00Z', '5 Sep, 14:32', '5 ก.ย., 14:32'],
    // 17:30 UTC on the 19th is already the 20th in Bangkok
    ['2026-12-19T17:30:00Z', '00:30', '00:30'],
  ])('labels a copy saved at %s', (iso, en, th) => {
    const saved = Date.parse(iso);
    expect(formatSavedCopyLabel(saved, 'en', now.getTime())).toBe(
      `Saved copy, updated ${en}`,
    );
    expect(formatSavedCopyLabel(saved, 'th', now.getTime())).toBe(
      `ข้อมูลที่บันทึกไว้ อัปเดตเมื่อ ${th}`,
    );
  });
});
