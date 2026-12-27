import { describe, expect, it } from 'vitest';
import {
  buildGuestListCsv,
  escapeCsvField,
} from '../../src/utils/guestListCsv';
import type { Booking } from '../../shared/types';

const HEADER =
  'Ticket Code,Guest Name,Contact,Date,Time,Adults,Youth,Total THB,Status,Source,Note';

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'b1',
    ticketCode: 'GS-1234',
    activitySlug: 'pottery-ari',
    activityTitle: 'Pottery in Ari',
    activityImage: '/img.jpg',
    category: 'Craft',
    neighborhood: 'Ari',
    meetingPoint: 'Studio',
    hostName: 'Host',
    date: '2026-12-10',
    time: '10:00',
    durationLabel: '2 hr',
    adults: 2,
    youths: 1,
    unitAdultPrice: 800,
    unitYouthPrice: 400,
    totalPrice: 1999.6,
    guestName: 'Somchai',
    guestPhone: '081 234 5678',
    paymentMethod: 'promptpay',
    status: 'upcoming',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('escapeCsvField', () => {
  it('returns plain values as they are', () => {
    expect(escapeCsvField('Somchai')).toBe('Somchai');
    expect(escapeCsvField(42)).toBe('42');
  });

  it('returns an empty string for null and undefined', () => {
    expect(escapeCsvField(null)).toBe('');
    expect(escapeCsvField(undefined)).toBe('');
  });

  it('quotes values with commas, quotes or line breaks', () => {
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvField('line1\nline2')).toBe('"line1\nline2"');
    expect(escapeCsvField('line1\r\nline2')).toBe('"line1\r\nline2"');
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tcmd'])(
    'prefixes a string that starts with a formula character: %j',
    (value) => {
      expect(escapeCsvField(value)).toBe(`'${value}`);
    },
  );

  it('prefixes and quotes a value that starts with \\r', () => {
    expect(escapeCsvField('\r=1+1')).toBe(`"'\r=1+1"`);
  });

  it('prefixes before quoting a formula with commas and quotes', () => {
    expect(escapeCsvField('=HYPERLINK("x","y")')).toBe(
      `"'=HYPERLINK(""x"",""y"")"`,
    );
  });

  it('leaves number values unchanged, including negatives', () => {
    expect(escapeCsvField(-500)).toBe('-500');
    expect(escapeCsvField(0)).toBe('0');
  });
});

describe('buildGuestListCsv', () => {
  it('returns only the header for no bookings', () => {
    expect(buildGuestListCsv([])).toBe(HEADER);
  });

  it('builds one row per booking with CRLF line endings', () => {
    const csv = buildGuestListCsv([makeBooking()]);
    expect(csv).toBe(
      `${HEADER}\r\nGS-1234,Somchai,081 234 5678,2026-12-10,10:00,2,1,2000,Confirmed,Online,`,
    );
  });

  it('prefers guestContact, then phone, then email', () => {
    const rows = buildGuestListCsv([
      makeBooking({ guestContact: 'LINE: somchai', guestEmail: 'a@b.co' }),
      makeBooking({ guestPhone: undefined, guestEmail: 'a@b.co' }),
      makeBooking({ guestPhone: '  ', guestEmail: undefined }),
    ]).split('\r\n');
    expect(rows[1].split(',')[2]).toBe('LINE: somchai');
    expect(rows[2].split(',')[2]).toBe('a@b.co');
    expect(rows[3].split(',')[2]).toBe('');
  });

  it('marks walk-in guests, maps status and escapes notes', () => {
    const csv = buildGuestListCsv([
      makeBooking({
        guestName: '  ',
        isWalkIn: true,
        status: 'completed',
        guestNote: 'Vegan, no nuts',
      }),
      makeBooking({ status: 'cancelled', notes: 'Old note' }),
    ]);
    const rows = csv.split('\r\n');
    expect(rows[1]).toBe(
      'GS-1234,Guest,081 234 5678,2026-12-10,10:00,2,1,2000,Checked In,Walk-in Guest,"Vegan, no nuts"',
    );
    expect(rows[2].endsWith(',Cancelled,Online,Old note')).toBe(true);
  });

  it('neutralises formulas in guest-controlled fields', () => {
    const csv = buildGuestListCsv([
      makeBooking({
        guestName: '=1+1',
        guestContact: '@evil',
        guestNote: '-cmd',
      }),
    ]);
    expect(csv.split('\r\n')[1]).toBe(
      "GS-1234,'=1+1,'@evil,2026-12-10,10:00,2,1,2000,Confirmed,Online,'-cmd",
    );
  });
});
