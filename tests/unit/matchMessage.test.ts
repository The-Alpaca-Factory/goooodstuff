import { describe, expect, it } from 'vitest';
import booking from '../../shared/i18n/locales/en/booking';
import review from '../../shared/i18n/locales/en/review';
import { matchMessage } from '../../src/utils/matchMessage';

const sources = import.meta.glob<string>(
  ['../../supabase/migrations/*.sql', '../../worker/**/*.ts'],
  { query: '?raw', import: 'default', eager: true },
);
const migrations = Object.entries(sources)
  .filter(([path]) => path.endsWith('.sql'))
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, sql]) => sql);

// The newest definition of a database function
function functionBody(name: string): string {
  const pattern = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function\\s+public\\.${name}\\s*\\(.*?\\bas\\s+(\\$\\w*\\$)(.*?)\\1`,
    'gis',
  );
  const found = migrations.flatMap((sql) => [...sql.matchAll(pattern)]);
  return found.at(-1)?.[2] ?? '';
}

// Each message the function raises, with a sample in place of each %
function raised(name: string): string[] {
  const sample = name === 'resolve_booking_selected_options' ? 'opt-1' : '2';
  const status = (text: string) =>
    text.includes('current status') ? 'refunded' : sample;
  return [
    ...new Set(
      [
        ...functionBody(name).matchAll(
          /(?:raise\s+exception|hint\s*=)\s*'((?:[^']|'')*)'/gi,
        ),
      ].map(([, text]) =>
        text.replaceAll("''", "'").replaceAll('%', status(text)),
      ),
    ),
  ].sort();
}

type Keys<T> = Record<string, keyof T | null>;

// From the raise statements of these functions in supabase/migrations; null never reaches a Guest through the app
const bookingFunctions: Record<string, Keys<typeof booking.error>> = {
  create_free_booking: {
    'Authentication required to create a booking': 'authBook',
    'Selected options must be a JSON array': 'selectedOptions',
    'At least one guest seat is required': 'seatRequired',
    'Guest phone number or LINE ID is required': 'phoneRequired',
    'Session not found': 'sessionNotFound',
    'This listing is not currently open for bookings': 'listingClosed',
    'Paid listings (price > 0) require PromptPay checkout':
      'paidNeedsPromptPay',
    'This session is sold out or no longer open': 'sessionSoldOut',
    'This session has already started': 'sessionStarted',
    'Not enough seats left for this session (2 remaining)': 'notEnoughSeats',
    'This listing does not allow youth guests': 'noYouth',
    'Please select at least one package option.': 'pickPackage',
    'You cannot book your own listing': 'ownListing',
    'You already have a free booking for this session': 'freeExists',
  },
  create_paid_booking: {
    'Authentication required to create a booking': 'authBook',
    'Selected options must be a JSON array': 'selectedOptions',
    'At least one guest seat is required': 'seatRequired',
    'Guest phone number or LINE ID is required': 'phoneRequired',
    'A Transfer Slip upload is required': 'slipRequired',
    'Transfer Slip must be uploaded to your own private folder': 'slipFolder',
    'Session not found': 'sessionNotFound',
    'This studio is not verified for public bookings': 'studioUnverified',
    'This listing is not currently open for bookings': 'listingClosed',
    'Free Listings do not use PromptPay checkout': 'freeNoPromptPay',
    'Free listings (price = 0) do not use PromptPay checkout':
      'freeNoPromptPayZero',
    'This listing does not allow youth guests': 'noYouth',
    'This PromptPay QR does not belong to this listing. Reload the page and try again.':
      'qrMismatch',
    'This host has not set up a Static PromptPay QR': 'hostNoQr',
    'This session is sold out or no longer open': 'sessionSoldOut',
    'This session has already started': 'sessionStarted',
    'You already have a booking awaiting host verification for this session':
      'pendingExists',
    'Not enough seats left for this session (2 remaining)': 'notEnoughSeats',
    'Please select at least one package option.': 'pickPackage',
    'You cannot book your own listing': 'ownListing',
    'Your Transfer Slip was not uploaded. Please choose it again.':
      'slipNotUploaded',
  },
  resolve_booking_selected_options: {
    'Selected options must be a JSON array': 'selectedOptions',
    'This listing does not define package pricing options': 'noPackages',
    'Invalid pricing option selected: opt-1': 'invalidOption',
    'Each selected option must be a JSON object': null,
    'Each selected option requires a string id': null,
    'Each selected option requires a non-empty id': null,
    'Duplicate pricing option selected: opt-1': null,
    'Option quantity must be a positive integer': null,
  },
  assert_booking_rate_limit: {
    // The app shows its own "Too many attempts" message for this code
    rate_limited: null,
    'Too many bookings in a short time. Try again in a few minutes.':
      'bookingLimit',
  },
  guest_cancel_booking: {
    'Authentication required to cancel a booking': 'authCancel',
    'Booking not found': 'bookingNotFound',
    'Forbidden: only the booking guest can cancel this booking':
      'notYourBooking',
    'Session not found': 'sessionNotFound',
    'Only upcoming bookings can be cancelled (current status: refunded)':
      'cancelStatus',
    'Self-cancellation is not available under the 48-hour reschedule policy; please contact the host at least 48 hours before the session starts':
      'cancelReschedule',
    'This booking is non-refundable under its cancellation policy':
      'cancelNonRefundable',
    'Free cancellation is only available more than 24 hours before the session starts':
      'cancelWindow',
  },
  guest_replace_transfer_slip: {
    'Authentication required to replace a Transfer Slip': 'authSlip',
    'A Transfer Slip upload is required': 'slipRequired',
    'Transfer Slip must be uploaded to your own private folder': 'slipFolder',
    'Booking not found': 'bookingNotFound',
    'Only a booking awaiting verification can get a new Transfer Slip (current status: refunded)':
      'slipNotPending',
    'The Transfer Slip was already replaced once': 'slipReplacedOnce',
    'The Transfer Slip can be replaced only after a failed slip check':
      'slipNotFailed',
    'Your Transfer Slip was not uploaded. Please choose it again.':
      'slipNotUploaded',
  },
  get_payment_details: {
    // The app shows the sign-in card, or its own load error
    'Sign in to see the PromptPay QR': null,
    payment_details_rate_limited: null,
    'You opened payment details for too many listings. Try again in an hour.':
      'qrLimit',
  },
};

const reviewMessages: Keys<typeof review.error> = {
  'Authentication required to submit a review': 'auth',
  'Listing ID is required': null,
  'Rating must be between 1 and 5 stars': 'ratingDb',
  'Review comment must be 2000 characters or fewer': 'tooLong',
  'Listing not found': 'listingMissing',
  'You have already reviewed this listing': 'already',
  'You cannot review your own listing': 'ownListing',
  'The Host has to check you in before you can review this listing':
    'notCheckedIn',
  'Only guests who have checked in can review this listing': 'notEligible',
  'The review opens after the Session ends': 'sessionNotEnded',
  'The Host cancelled this Session, so it cannot be reviewed':
    'sessionCancelled',
};

// Listed from worker/: the text as written there, what the Guest gets, and its key
const slipReasons: [string, string, keyof typeof booking.slipReason | null][] =
  [
    [
      '`Paid ${formatThb(amount)}, expected ${formatThb(booking.total)}`',
      'Paid ฿400, expected ฿1,500',
      'amount',
    ],
    [
      '`Paid a different amount, expected ${formatThb(booking.total)}`',
      'Paid a different amount, expected ฿1,500',
      'amountUnknown',
    ],
    [
      "'Slip is dated before this booking'",
      'Slip is dated before this booking',
      'early',
    ],
    ["'Slip not found at the bank'", 'Slip not found at the bank', 'notFound'],
    [
      "'Transfer Slip could not be read automatically'",
      'Transfer Slip could not be read automatically',
      'unreadable',
    ],
    [
      "'Paid to a different PromptPay than your QR'",
      'Paid to a different PromptPay than your QR',
      'receiver',
    ],
    // The Guest panel shows no reason for these results
    ["'Slip flagged as possibly fake'", 'Slip flagged as possibly fake', null],
    [
      "'Slip2Go has seen this slip before'",
      'Slip2Go has seen this slip before',
      null,
    ],
    [
      "'Slip2Go has seen this slip before: review it'",
      'Slip2Go has seen this slip before: review it',
      null,
    ],
    [
      "'Slip reference conflict: review the slip'",
      'Slip reference conflict: review the slip',
      null,
    ],
    [
      "'This Transfer Slip may have been used for another booking: review it'",
      'This Transfer Slip may have been used for another booking: review it',
      null,
    ],
    [
      "'Not auto-checked: review the slip'",
      'Not auto-checked: review the slip',
      null,
    ],
  ];

const keysOf = <K extends string>(
  messages: string[],
  english: Record<K, string>,
) =>
  Object.fromEntries(
    messages.map((m) => [m, matchMessage(m, english)?.key ?? null]),
  );

describe('matchMessage on the messages a Guest can get (#666)', () => {
  it.each(Object.entries(bookingFunctions))('%s', (name, expected) => {
    expect(raised(name)).toEqual(Object.keys(expected).sort());
    expect(keysOf(Object.keys(expected), booking.error)).toEqual(expected);
  });

  it('submit_listing_review', () => {
    expect(raised('submit_listing_review')).toEqual(
      Object.keys(reviewMessages).sort(),
    );
    expect(keysOf(Object.keys(reviewMessages), review.error)).toEqual(
      reviewMessages,
    );
  });

  const worker = Object.entries(sources)
    .filter(([path]) => path.endsWith('.ts'))
    .map(([, source]) => source)
    .join('\n');

  it.each(slipReasons)('Slip Check reason %s', (written, message, key) => {
    expect(worker).toContain(written);
    expect(matchMessage(message, booking.slipReason)?.key ?? null).toBe(key);
  });

  it('the rejection note the database writes for a reused slip', () => {
    for (const name of ['system_reject_duplicate_slip']) {
      expect(functionBody(name)).toContain(`'${booking.ticket.slipReused}'`);
    }
  });
});
