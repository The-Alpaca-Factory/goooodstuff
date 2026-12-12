import type {
  ListingCategory,
  ListingImage,
  CancellationPolicy,
  DiscoverDateItem,
  PresetCoverPhoto,
} from '../types';

const RAW_BASE_URL = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
const BASE_URL = RAW_BASE_URL.endsWith('/') ? RAW_BASE_URL : `${RAW_BASE_URL}/`;

export const BANGKOK_TIMEZONE = 'Asia/Bangkok';

const listingImage = (filename: string) =>
  `${BASE_URL}images/activities/${filename}`;

export const ALL_CATEGORIES: ListingCategory[] = [
  'Craft',
  'Food',
  'Culture',
  'Wellness',
  'Outdoor',
  'Social',
];

// Discover Listings load from Postgres; these presets only feed the CoverPhotoPicker gallery
export const PRESET_COVER_PHOTOS: PresetCoverPhoto[] = [
  {
    key: 'pottery-0',
    category: 'Craft',
    url: listingImage('pottery-1.webp'),
    alt: 'Hands shaping wet stoneware clay on a pottery wheel in sunlit studio',
    caption: 'Guided centering and pulling on your own electric wheel',
  },
  {
    key: 'pottery-1',
    category: 'Craft',
    url: listingImage('pottery-2.webp'),
    alt: 'Finished ceramic mugs and bowls drying on wooden studio shelves',
    caption: 'Pick your favorite glaze from 12 house-mixed finishes',
  },
  {
    key: 'pottery-2',
    category: 'Craft',
    url: listingImage('pottery-3.webp'),
    alt: 'Cozy leafy ceramic studio in Ari with aprons and clay tools',
    caption: 'Small-group studio tucked down quiet Soi Ari 4',
  },
  {
    key: 'cooking-0',
    category: 'Food',
    url: listingImage('cooking-1.webp'),
    alt: 'Fresh Thai herbs, mortar and pestle, and vibrant green curry ingredients on a wooden counter',
    caption: 'Pound aromatic curry paste from scratch in a granite mortar',
  },
  {
    key: 'cooking-1',
    category: 'Food',
    url: listingImage('cooking-2.webp'),
    alt: 'Bangkok local morning market stalls overflowing with chilies, galangal, and kaffir lime',
    caption: 'Guided herb & spice tasting walk through the local market',
  },
  {
    key: 'cooking-2',
    category: 'Food',
    url: listingImage('cooking-3.webp'),
    alt: 'Three freshly plated Thai dishes served family-style at a warm dining table',
    caption: 'Sit down together for the three-course meal you cooked',
  },
  {
    key: 'wine-0',
    category: 'Social',
    url: listingImage('wine-1.webp'),
    alt: 'Amber skin-contact and natural red wines poured in candlelight at a cozy wooden bar',
    caption:
      'Curated flight of 4 natural wines — pét-nat, orange, chilled red & wild white',
  },
  {
    key: 'wine-1',
    category: 'Social',
    url: listingImage('wine-2.webp'),
    alt: 'Friends clinking wine glasses around an artisanal cheese and sourdough grazing board',
    caption: 'Designed for solo goers and friends looking to meet new people',
  },
  {
    key: 'wine-2',
    category: 'Social',
    url: listingImage('wine-3.webp'),
    alt: 'Warmly lit Thonglor loft with vinyl turntable and bottles lined along wooden shelves',
    caption: 'All-vinyl listening set all evening in our Soi 10 loft',
  },
  {
    key: 'yoga-0',
    category: 'Wellness',
    url: listingImage('yoga-1.webp'),
    alt: 'Small group practicing sunset yoga on a wooden rooftop overlooking Bangkok skyline',
    caption: 'Unwind as the sky turns amber and pink over Sathorn',
  },
  {
    key: 'yoga-1',
    category: 'Wellness',
    url: listingImage('yoga-2.webp'),
    alt: 'Yoga mats, cork blocks, and chilled herbal towels laid out on a breezy terrace',
    caption: 'Manduka mats, cork blocks, and cold lemongrass towels provided',
  },
  {
    key: 'yoga-2',
    category: 'Wellness',
    url: listingImage('yoga-3.webp'),
    alt: 'Relaxing evening savasana with warm string lights and city skyline at dusk',
    caption:
      'Closing breathwork and singing-bowl savasana under the city lights',
  },
  {
    key: 'heritage-0',
    category: 'Culture',
    url: listingImage('heritage-1.webp'),
    alt: 'Sunlit narrow alley in Talad Noi with vintage shophouses, murals, and potted plants',
    caption: 'Wander 200-year-old riverside lanes before the midday heat',
  },
  {
    key: 'heritage-1',
    category: 'Culture',
    url: listingImage('heritage-2.webp'),
    alt: 'Traditional Chinese courtyard mansion and ornate red shrine doorway in Bangkok Old Town',
    caption: 'Step inside tucked-away family courtyards & heritage shrines',
  },
  {
    key: 'heritage-2',
    category: 'Culture',
    url: listingImage('heritage-3.webp'),
    alt: 'Traditional iced Thai coffee and warm pastry served on a wooden counter in an old shophouse',
    caption:
      'Tasting stops for charcoal-roasted coffee & handmade sesame puffs',
  },
  {
    key: 'kayak-0',
    category: 'Outdoor',
    url: listingImage('kayak-1.webp'),
    alt: 'Kayakers paddling quietly along a lush green palm-lined canal in Bang Krachao at morning light',
    caption: 'Glide beneath nipa palms just 15 minutes from central Bangkok',
  },
  {
    key: 'kayak-1',
    category: 'Outdoor',
    url: listingImage('kayak-2.webp'),
    alt: 'Traditional wooden stilt houses and tropical gardens beside calm emerald water',
    caption: 'Spot kingfishers, water monitors, and riverside stilted gardens',
  },
  {
    key: 'kayak-2',
    category: 'Outdoor',
    url: listingImage('kayak-3.webp'),
    alt: 'Fresh young coconuts and tropical fruit served at a shaded canal-side deck',
    caption: 'Mid-paddle stop for chilled Nam Hom coconut & canal-side snacks',
  },
];

export function getPresetPhotoForCategory(
  category: ListingCategory,
  fallbackAlt?: string,
): ListingImage {
  const matched =
    PRESET_COVER_PHOTOS.find((photo) => photo.category === category) ??
    PRESET_COVER_PHOTOS[0];
  return {
    url: matched.url,
    alt: fallbackAlt || matched.alt,
    caption: matched.caption,
  };
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseIsoDate(iso: string): Date | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day);
}

/** Returns YYYY-MM-DD in Asia/Bangkok local time */
export function getBangkokDateIso(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: BANGKOK_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/** Extracts Bangkok local YYYY-MM-DD and HH:mm from an ISO timestamptz string */
export function extractBangkokDateAndTime(isoTimestamp: string): {
  dateIso: string;
  time: string;
} {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return { dateIso: getBangkokDateIso(), time: '14:00' };
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: BANGKOK_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(parsed);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get('year') ?? '2026';
  const month = map.get('month') ?? '01';
  const day = map.get('day') ?? '01';
  const rawHour = map.get('hour') ?? '14';
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = map.get('minute') ?? '00';
  return {
    dateIso: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
  };
}

export function createDiscoverDateItem(iso: string): DiscoverDateItem {
  const d = parseIsoDate(iso);
  if (!d) {
    return { iso, dayShort: '', dayNum: iso, monthShort: '', label: iso };
  }
  const dayShort = WEEKDAYS_SHORT[d.getDay()];
  const dayNum = String(d.getDate());
  const monthShort = MONTHS_SHORT[d.getMonth()];
  return {
    iso,
    dayShort,
    dayNum,
    monthShort,
    label: `${dayShort} ${dayNum} ${monthShort}`,
  };
}

export function buildDiscoverDates(
  days = 7,
  baseDate: Date = new Date(),
): DiscoverDateItem[] {
  const todayIso = getBangkokDateIso(baseDate);
  const start = parseIsoDate(todayIso) ?? baseDate;
  const result: DiscoverDateItem[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + i,
    );
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    result.push(createDiscoverDateItem(iso));
  }
  return result;
}

export const DISCOVER_DATES: DiscoverDateItem[] = buildDiscoverDates(7);

export function formatPrice(amount: number): string {
  if (amount <= 0) return 'Free';
  return `฿${Math.round(amount).toLocaleString('en-US')}`;
}

export function formatCancellationPolicyLabel(
  policy: CancellationPolicy | string | undefined,
): string {
  if (policy === 'non_refundable') {
    return 'Non-refundable once your booking is confirmed.';
  }
  if (policy === 'reschedule_48h') {
    return 'Non-refundable. Reschedule by contacting the host at least 48 hours before session start.';
  }
  if (policy === 'free_24h' || !policy) {
    return 'Free cancellation up to 24 hours before session start.';
  }
  return policy;
}

export function formatDateShort(iso: string): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  return `${WEEKDAYS_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function formatDateLong(iso: string): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  const weekdaysLong = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return `${weekdaysLong[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatSessionBadge(dateIso: string, time: string): string {
  const d = parseIsoDate(dateIso);
  if (!d) return time;
  return `${WEEKDAYS_SHORT[d.getDay()]} ${time}`;
}
