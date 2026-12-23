// Pinned results of "the Listing's own QR wins, else the Studio default", shared by the mapper and SQL parity tests (#359)
export interface ListingPayment {
  qr_url: string | null;
  account_name: string | null;
  id: string | null;
  target_type: string | null;
  target: string | null;
}

export interface StudioPayment {
  qr_url: string | null;
  account_name: string | null;
  id: string | null;
  target_type: string | null;
  target: string | null;
}

export interface PaymentDestination {
  qr_url: string | null;
  account_name: string | null;
  promptpay_id: string | null;
  target_type: string | null;
  target: string | null;
}

const NONE: ListingPayment = {
  qr_url: null,
  account_name: null,
  id: null,
  target_type: null,
  target: null,
};

export const paymentDestinationCases: {
  name: string;
  listing: ListingPayment;
  studio: StudioPayment;
  expected: PaymentDestination;
}[] = [
  {
    name: 'Listing QR only',
    listing: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: 'Listing Name',
      id: '0811111111',
      target_type: 'phone',
      target: '0811111111',
    },
    studio: NONE,
    expected: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: 'Listing Name',
      promptpay_id: '0811111111',
      target_type: 'phone',
      target: '0811111111',
    },
  },
  {
    name: 'Studio default only',
    listing: NONE,
    studio: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      id: '0822222222',
      target_type: 'national_id',
      target: '1234567890123',
    },
    expected: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      promptpay_id: '0822222222',
      target_type: 'national_id',
      target: '1234567890123',
    },
  },
  {
    name: 'both: the Listing wins, and its missing name falls back to the Studio',
    listing: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: null,
      id: '0811111111',
      target_type: 'phone',
      target: '0811111111',
    },
    studio: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      id: '0822222222',
      target_type: 'national_id',
      target: '1234567890123',
    },
    expected: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: 'Studio Name',
      promptpay_id: '0811111111',
      target_type: 'phone',
      target: '0811111111',
    },
  },
  {
    name: 'neither',
    listing: NONE,
    studio: NONE,
    expected: {
      qr_url: null,
      account_name: null,
      promptpay_id: null,
      target_type: null,
      target: null,
    },
  },
  {
    name: 'Listing QR with no readable Target: no Studio target is borrowed',
    listing: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: 'Listing Name',
      id: '0811111111',
      target_type: null,
      target: null,
    },
    studio: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      id: '0822222222',
      target_type: 'national_id',
      target: '1234567890123',
    },
    expected: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: 'Listing Name',
      promptpay_id: '0811111111',
      target_type: null,
      target: null,
    },
  },
  {
    name: 'Studio QR with no readable Target: no Listing target is borrowed',
    listing: {
      qr_url: null,
      account_name: null,
      id: null,
      target_type: 'phone',
      target: '0811111111',
    },
    studio: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      id: '0822222222',
      target_type: null,
      target: null,
    },
    expected: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      promptpay_id: '0822222222',
      target_type: null,
      target: null,
    },
  },
  {
    name: 'a blank Listing QR counts as none, and the Studio names win',
    listing: {
      qr_url: '   ',
      account_name: 'Listing Name',
      id: '0811111111',
      target_type: 'phone',
      target: '0811111111',
    },
    studio: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      id: '0822222222',
      target_type: 'national_id',
      target: '1234567890123',
    },
    expected: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      promptpay_id: '0822222222',
      target_type: 'national_id',
      target: '1234567890123',
    },
  },
  {
    name: 'Listing QR with no ID: the Studio ID is not shown beside it (#512)',
    listing: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: null,
      id: null,
      target_type: null,
      target: null,
    },
    studio: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      id: '0822222222',
      target_type: null,
      target: null,
    },
    expected: {
      qr_url: 'https://cdn.example.com/listing.png',
      account_name: 'Studio Name',
      promptpay_id: null,
      target_type: null,
      target: null,
    },
  },
  {
    name: 'Studio QR with no ID: the Listing ID is not shown beside it (#512)',
    listing: {
      qr_url: null,
      account_name: null,
      id: '0811111111',
      target_type: null,
      target: null,
    },
    studio: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      id: null,
      target_type: null,
      target: null,
    },
    expected: {
      qr_url: 'https://cdn.example.com/studio.png',
      account_name: 'Studio Name',
      promptpay_id: null,
      target_type: null,
      target: null,
    },
  },
];
