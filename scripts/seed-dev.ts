/**
 * Standalone dev/staging-only seed script (`bun run seed:dev`).
 * Uses SUPABASE_SERVICE_ROLE_KEY from .env.local (NEVER imported by src/).
 * Idempotently seeds a verified dev Host/Studio and 6 realistic Bangkok Listings
 * with upcoming Bangkok-time open Sessions so Discover has live Postgres data.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim();
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error(
    'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.',
  );
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

const DEV_HOST_EMAIL = 'dev-host@goooodstuff.dev';
const DEV_HOST_NAME = 'Ploy Ari Collective';
const DEV_STUDIO_NAME = 'Bangkok Makers Collective';
const DEV_STUDIO_BIO =
  'Independent Bangkok craftspeople, chefs, and guides hosting small-group workshops across Ari, Phrom Phong, Thonglor, Sathorn, Talad Noi, and Bang Krachao.';

// promptpay_qr_url must be https (listings_promptpay_qr_url_safe), so the placeholder lives in Storage
const DEV_PROMPTPAY_QR_FILE = path.resolve(
  process.cwd(),
  'scripts/assets/dev-promptpay-qr.png',
);

async function uploadDevPromptPayQr(hostUserId: string): Promise<string> {
  const objectPath = `${hostUserId}/dev-promptpay-qr.png`;
  const { error } = await admin.storage
    .from('promptpay-qrs-private')
    .upload(objectPath, await readFile(DEV_PROMPTPAY_QR_FILE), {
      contentType: 'image/png',
      upsert: true,
    });
  if (error) {
    throw new Error(`Failed to upload dev PromptPay QR: ${error.message}`);
  }
  // A private object is stored as a reference (#512)
  return admin.storage
    .from('promptpay-qrs-private')
    .getPublicUrl(objectPath)
    .data.publicUrl.replace('/object/public/', '/object/authenticated/');
}

function getBangkokDateOffsetIso(daysFromToday: number): string {
  const now = new Date();
  const bangkokToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const [y, m, d] = bangkokToday.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1, d + daysFromToday));
  const yy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(target.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function buildBangkokTimestamptz(
  daysFromToday: number,
  timeHHMM: string,
  durationHours: number,
): { starts_at: string; ends_at: string } {
  const dateIso = getBangkokDateOffsetIso(daysFromToday);
  const startsAtIso = `${dateIso}T${timeHHMM}:00+07:00`;
  const startDate = new Date(startsAtIso);
  const endDate = new Date(
    startDate.getTime() + durationHours * 60 * 60 * 1000,
  );
  return {
    starts_at: startDate.toISOString(),
    ends_at: endDate.toISOString(),
  };
}

interface SeedSessionSpec {
  daysFromToday: number;
  time: string;
  capacity: number;
  bookedSeats: number;
}

interface SeedListingSpec {
  slug: string;
  title: string;
  tagline: string;
  category: string;
  custom_category_label?: string | null;
  neighborhood: string;
  meeting_point: string;
  meeting_note: string;
  level: string;
  price: number;
  youth_allowed: boolean;
  youth_price: number;
  youth_note: string;
  duration_hours: number;
  max_group_size: number;
  cancellation_policy: 'free_24h' | 'non_refundable';
  rating_avg: number;
  review_count: number;
  images: Array<{ url: string; alt: string; caption?: string }>;
  about: {
    intro: string;
    steps: Array<{ title: string; description: string }>;
    included: string[];
    takeHome?: string;
    goodToKnow: string[];
  };
  sessions: SeedSessionSpec[];
}

const SEED_LISTINGS: SeedListingSpec[] = [
  {
    slug: 'pottery',
    title: 'Wheel-Throwing Pottery · ปั้นเซรามิกอารีย์',
    tagline:
      'Center clay, shape two stoneware pieces, and unwind in a leafy Ari studio.',
    category: 'Craft',
    neighborhood: 'Ari',
    meeting_point: 'Soi Ari 4, Phaya Thai',
    meeting_note:
      '6 min walk from Ari BTS Exit 3 — look for the terracotta gate',
    level: 'Beginner friendly',
    price: 850,
    youth_allowed: true,
    youth_price: 425,
    youth_note: '50% off for ages 10–17',
    duration_hours: 2,
    max_group_size: 6,
    cancellation_policy: 'free_24h',
    rating_avg: 4.9,
    review_count: 128,
    images: [
      {
        url: '/images/activities/pottery-1.webp',
        alt: 'Hands shaping wet stoneware clay on a pottery wheel in sunlit studio',
        caption: 'Guided centering and pulling on your own electric wheel',
      },
      {
        url: '/images/activities/pottery-2.webp',
        alt: 'Finished ceramic mugs and bowls drying on wooden studio shelves',
        caption: 'Pick your favorite glaze from 12 house-mixed finishes',
      },
      {
        url: '/images/activities/pottery-3.webp',
        alt: 'Cozy leafy ceramic studio in Ari with aprons and clay tools',
        caption: 'Small-group studio tucked down quiet Soi Ari 4',
      },
    ],
    about: {
      intro:
        'Spend two unhurried hours getting your hands muddy in a sun-drenched garden studio in Ari. Complete beginners welcome — you will throw up to two stoneware vessels with close 1-on-1 guidance.',
      steps: [
        {
          title: 'Clay prep & studio welcome',
          description:
            'Sip iced oolong tea, tie on a linen apron, and wedge your stoneware clay.',
        },
        {
          title: 'Wheel demo & centering',
          description:
            'Learn steady hand positioning to center clay smoothly on the wheel.',
        },
        {
          title: 'Shape two pieces',
          description:
            'Throw a matcha bowl, espresso cup, or bud vase at your own pace.',
        },
        {
          title: 'Glaze selection',
          description:
            'Choose your glaze finish; we trim, bisque, and kiln-fire ready in 2 weeks.',
        },
      ],
      included: [
        '1.5 kg Thai stoneware clay',
        'Apron, tools & individual pottery wheel',
        'Kiln firing & glazing for 2 pieces',
        'Iced oolong tea & studio snacks',
      ],
      takeHome:
        '2 kiln-fired ceramic pieces (pickup in Ari or Bangkok courier)',
      goodToKnow: [
        'Trim fingernails short before class for easier throwing',
        'Wear clothes you don’t mind getting a little clay on',
        'Complete beginners welcome — no prior experience needed',
        'Small group · max 6 wheels per session',
      ],
    },
    sessions: [
      { daysFromToday: 1, time: '14:00', capacity: 6, bookedSeats: 2 },
      { daysFromToday: 1, time: '17:00', capacity: 6, bookedSeats: 1 },
      { daysFromToday: 3, time: '10:30', capacity: 6, bookedSeats: 3 },
      { daysFromToday: 5, time: '14:00', capacity: 6, bookedSeats: 0 },
    ],
  },
  {
    slug: 'cooking',
    title: 'Market-to-Table Thai Cooking',
    tagline:
      'Shop a neighborhood morning market, pound fresh curry paste, and cook a three-dish feast.',
    category: 'Food',
    neighborhood: 'Phrom Phong',
    meeting_point: 'Phrom Phong BTS, exit 3',
    meeting_note:
      'Meet your host by the Benchasiri Park stairs under BTS Exit 3',
    level: 'All levels',
    price: 1200,
    youth_allowed: true,
    youth_price: 600,
    youth_note: '50% off for ages 8–17',
    duration_hours: 3,
    max_group_size: 8,
    cancellation_policy: 'free_24h',
    rating_avg: 4.8,
    review_count: 214,
    images: [
      {
        url: '/images/activities/cooking-1.webp',
        alt: 'Fresh Thai herbs, mortar and pestle, and vibrant green curry ingredients on a wooden counter',
        caption: 'Pound aromatic curry paste from scratch in a granite mortar',
      },
      {
        url: '/images/activities/cooking-2.webp',
        alt: 'Bangkok local morning market stalls overflowing with chilies, galangal, and kaffir lime',
        caption: 'Guided herb & spice tasting walk through the local market',
      },
      {
        url: '/images/activities/cooking-3.webp',
        alt: 'Three freshly plated Thai dishes served family-style at a warm dining table',
        caption: 'Sit down together for the three-course meal you cooked',
      },
    ],
    about: {
      intro:
        'Taste Bangkok through its neighborhood market stalls before stepping into a breezy home kitchen. Learn how Thai cooks balance heat, sweetness, tang, and umami without measuring spoons.',
      steps: [
        {
          title: 'Market walk',
          description:
            'Explore produce stalls with Chef Pim to smell, taste, and pick seasonal herbs.',
        },
        {
          title: 'Curry paste from scratch',
          description:
            'Pound lemongrass, galangal, shallots, and chilies by hand in a stone mortar.',
        },
        {
          title: 'Cook three dishes',
          description:
            'Wok-fry, simmer, and plate green curry, crispy pomelo salad, and mango sticky rice.',
        },
        {
          title: 'Eat together',
          description:
            'Gather around the family table with chilled lemongrass-pandan tea.',
        },
      ],
      included: [
        'All ingredients',
        'Printed recipe cards',
        'Full meal and drinks',
      ],
      takeHome: 'Printed recipe cards',
      goodToKnow: [
        'Tell us about allergies when booking',
        'Vegetarian option available',
        'No experience needed',
        'Small group · max 8',
      ],
    },
    sessions: [
      { daysFromToday: 1, time: '10:00', capacity: 8, bookedSeats: 3 },
      { daysFromToday: 2, time: '10:00', capacity: 8, bookedSeats: 1 },
      { daysFromToday: 4, time: '16:00', capacity: 8, bookedSeats: 2 },
    ],
  },
  {
    slug: 'wine',
    title: 'Natural Wine & Vinyl Social',
    tagline:
      'Four low-intervention pours, vinyl records, and easy conversation in a hidden Thonglor loft.',
    category: 'Social',
    neighborhood: 'Thonglor',
    meeting_point: 'Thonglor Soi 10',
    meeting_note: 'Upstairs above the coffee roastery on Soi 10 — buzzer #2',
    level: 'All levels',
    price: 690,
    youth_allowed: false,
    youth_price: 690,
    youth_note: '20+ only (Thailand legal drinking age)',
    duration_hours: 2,
    max_group_size: 14,
    cancellation_policy: 'non_refundable',
    rating_avg: 4.7,
    review_count: 96,
    images: [
      {
        url: '/images/activities/wine-1.webp',
        alt: 'Amber skin-contact and natural red wines poured in candlelight at a cozy wooden bar',
        caption:
          'Curated flight of 4 natural wines — pét-nat, orange, chilled red & wild white',
      },
      {
        url: '/images/activities/wine-2.webp',
        alt: 'Friends clinking wine glasses around an artisanal cheese and sourdough grazing board',
        caption:
          'Designed for solo goers and friends looking to meet new people',
      },
      {
        url: '/images/activities/wine-3.webp',
        alt: 'Warmly lit Thonglor loft with vinyl turntable and bottles lined along wooden shelves',
        caption: 'All-vinyl listening set all evening in our Soi 10 loft',
      },
    ],
    about: {
      intro:
        'Skip the stiff tasting notes. Our evening social pairs four funky, super-drinkable natural wines with warm conversation prompts, sourdough & Thai artisanal cheeses, and a relaxed vinyl soundtrack.',
      steps: [
        {
          title: 'Welcome pét-nat',
          description:
            'Grab a chilled sparkling glass on arrival and settle into the loft.',
        },
        {
          title: 'Three guided pours',
          description:
            'Taste skin-contact orange, chilled Jura-style red, and a surprise wildcard bottle.',
        },
        {
          title: 'Grazing & table swaps',
          description:
            'Share locally made cheeses, pickles, and easy icebreaker cards.',
        },
      ],
      included: [
        '4 tasting pours (75 ml each) of natural wine',
        'Artisanal cheese, sourdough & seasonal fruit board',
        'Non-alcoholic botanical flight option on request',
      ],
      takeHome: 'Tasting zine with bottle notes & Bangkok wine bar map',
      goodToKnow: [
        'Guests must be 20+ with valid photo ID (Thailand alcohol law)',
        '70% of guests attend solo — super welcoming vibe',
        'Up to 14 guests around one long table',
      ],
    },
    sessions: [
      { daysFromToday: 2, time: '19:30', capacity: 14, bookedSeats: 6 },
      { daysFromToday: 4, time: '19:30', capacity: 14, bookedSeats: 4 },
      { daysFromToday: 6, time: '19:30', capacity: 14, bookedSeats: 2 },
    ],
  },
  {
    slug: 'yoga',
    title: 'Rooftop Sunset Yoga',
    tagline:
      'Golden-hour vinyasa flow 18 floors above Sathorn with Bangkok skyline breezes.',
    category: 'Wellness',
    neighborhood: 'Sathorn',
    meeting_point: 'Sathorn Soi 11, rooftop level',
    meeting_note:
      'Check in at the lobby desk for rooftop lift keycard (Floor 18)',
    level: 'All levels',
    price: 450,
    youth_allowed: true,
    youth_price: 225,
    youth_note: '50% off for ages 12–17',
    duration_hours: 1,
    max_group_size: 12,
    cancellation_policy: 'free_24h',
    rating_avg: 4.9,
    review_count: 173,
    images: [
      {
        url: '/images/activities/yoga-1.webp',
        alt: 'Small group practicing sunset yoga on a wooden rooftop overlooking Bangkok skyline',
        caption: 'Unwind as the sky turns amber and pink over Sathorn',
      },
      {
        url: '/images/activities/yoga-2.webp',
        alt: 'Yoga mats, cork blocks, and chilled herbal towels laid out on a breezy terrace',
        caption:
          'Manduka mats, cork blocks, and cold lemongrass towels provided',
      },
      {
        url: '/images/activities/yoga-3.webp',
        alt: 'Relaxing evening savasana with warm string lights and city skyline at dusk',
        caption:
          'Closing breathwork and singing-bowl savasana under the city lights',
      },
    ],
    about: {
      intro:
        'Trade the rush-hour BTS for an hour of fluid movement and deep breathwork high above Sathorn. Tailored for stiff desk shoulders and curious beginners alike.',
      steps: [
        {
          title: 'Arrive & settle in',
          description:
            'Roll out a provided Manduka mat and catch the late-afternoon breeze.',
        },
        {
          title: 'Golden-hour vinyasa',
          description:
            '40 minutes of steady, all-levels flow with clear options for every body.',
        },
        {
          title: 'Dusk savasana & tea',
          description:
            'Cool lemongrass towel, sound-bowl rest, and chilled butterfly-pea tea.',
        },
      ],
      included: [
        'Sanitized Manduka mat & cork blocks',
        'Chilled lemongrass face towel',
        'Iced butterfly-pea & ginger tea after class',
      ],
      goodToKnow: [
        'Arrive 10 minutes early for the rooftop elevator',
        'Changing room & lockers available on Floor 17',
        'Small group · max 12 mats',
      ],
    },
    sessions: [
      { daysFromToday: 1, time: '17:30', capacity: 12, bookedSeats: 5 },
      { daysFromToday: 3, time: '17:30', capacity: 12, bookedSeats: 4 },
      { daysFromToday: 5, time: '17:30', capacity: 12, bookedSeats: 2 },
    ],
  },
  {
    slug: 'heritage',
    title: 'Old Town Heritage Walk · เดินย่านตลาดน้อย',
    tagline:
      'Hidden shrines, cast-iron workshops, street art alleys, and charcoal-brewed coffee in Talad Noi.',
    category: 'Culture',
    neighborhood: 'Talad Noi',
    meeting_point: 'Talad Noi, Chinatown',
    meeting_note: 'Meet outside Holy Rosary Church gate near River City pier',
    level: 'All levels',
    price: 550,
    youth_allowed: true,
    youth_price: 275,
    youth_note: '50% off for ages 8–17',
    duration_hours: 2,
    max_group_size: 10,
    cancellation_policy: 'free_24h',
    rating_avg: 4.6,
    review_count: 84,
    images: [
      {
        url: '/images/activities/heritage-1.webp',
        alt: 'Sunlit narrow alley in Talad Noi with vintage shophouses, murals, and potted plants',
        caption: 'Wander 200-year-old riverside lanes before the midday heat',
      },
      {
        url: '/images/activities/heritage-2.webp',
        alt: 'Traditional Chinese courtyard mansion and ornate red shrine doorway in Bangkok Old Town',
        caption: 'Step inside tucked-away family courtyards & heritage shrines',
      },
      {
        url: '/images/activities/heritage-3.webp',
        alt: 'Traditional iced Thai coffee and warm pastry served on a wooden counter in an old shophouse',
        caption:
          'Tasting stops for charcoal-roasted coffee & handmade sesame puffs',
      },
    ],
    about: {
      intro:
        'Explore Bangkok’s oldest riverside trading quarter at walking pace. We weave past century-old machine shops, Hokkien courtyards, and contemporary street murals while sampling beloved local snacks.',
      steps: [
        {
          title: 'Riverside origins',
          description:
            'Start at Holy Rosary Church and trace Talad Noi’s early harbor trade.',
        },
        {
          title: 'Shophouse alleys & craftspeople',
          description:
            'Peek into metal workshops, antique shrines, and So Heng Tai mansion.',
        },
        {
          title: 'Neighborhood snack stops',
          description:
            'Taste warm chive dumplings and iced charcoal-brewed coffee.',
        },
      ],
      included: [
        '2-hour guided walk with local historian',
        '2 local snack tastings & traditional iced coffee/tea',
        'Printed illustrated Talad Noi pocket map',
      ],
      takeHome: 'Illustrated Talad Noi pocket map',
      goodToKnow: [
        'Wear comfortable walking shoes & bring sunglasses or a hat',
        'Easy flat route (~2.2 km) with shaded pauses',
        'Small group · max 10 guests',
      ],
    },
    sessions: [
      { daysFromToday: 2, time: '09:00', capacity: 10, bookedSeats: 3 },
      { daysFromToday: 4, time: '09:00', capacity: 10, bookedSeats: 2 },
      { daysFromToday: 6, time: '15:30', capacity: 10, bookedSeats: 0 },
    ],
  },
  {
    slug: 'kayak',
    title: 'Bang Krachao Canal Kayak',
    tagline:
      'Paddle shaded mangrove canals through Bangkok’s “Green Lung” with fresh coconut breaks.',
    category: 'Outdoor',
    neighborhood: 'Bang Krachao',
    meeting_point: 'Bang Krachao pier',
    meeting_note:
      'Take the 5-min wooden ferry from Wat Khlong Toei Nok pier — we meet right at the dock',
    level: 'Beginner friendly',
    price: 990,
    youth_allowed: true,
    youth_price: 495,
    youth_note: '50% off for ages 8–17 (tandem kayak with adult)',
    duration_hours: 3,
    max_group_size: 8,
    cancellation_policy: 'free_24h',
    rating_avg: 4.8,
    review_count: 141,
    images: [
      {
        url: '/images/activities/kayak-1.webp',
        alt: 'Kayakers paddling quietly along a lush green palm-lined canal in Bang Krachao at morning light',
        caption:
          'Glide beneath nipa palms just 15 minutes from central Bangkok',
      },
      {
        url: '/images/activities/kayak-2.webp',
        alt: 'Traditional wooden stilt houses and tropical gardens beside calm emerald water',
        caption:
          'Spot kingfishers, water monitors, and riverside stilted gardens',
      },
      {
        url: '/images/activities/kayak-3.webp',
        alt: 'Fresh young coconuts and tropical fruit served at a shaded canal-side deck',
        caption:
          'Mid-paddle stop for chilled Nam Hom coconut & canal-side snacks',
      },
    ],
    about: {
      intro:
        'Cross the river and suddenly the skyscrapers vanish. Glide by kayak through calm, tree-canopied khlongs in Bang Krachao, pausing at a family orchard for chilled young coconuts.',
      steps: [
        {
          title: 'Pier briefing & gear-up',
          description:
            'Fit your life vest, waterproof dry bag, and practice easy paddle strokes.',
        },
        {
          title: 'Mangrove & palm canals',
          description:
            'Follow our guide through calm back-canals lined with nipa palms and orchids.',
        },
        {
          title: 'Orchard coconut break',
          description:
            'Dock at a shaded riverside deck for fresh coconuts and seasonal fruit.',
        },
      ],
      included: [
        'Single or tandem sit-on-top kayak & paddle',
        'Life vest & 10L waterproof dry bag',
        'Fresh Nam Hom coconut, fruit & cold drinking water',
      ],
      goodToKnow: [
        'Wear quick-dry clothing, sandals with straps, and sunscreen',
        'Beginner-friendly flat water — no rapids or heavy wakes',
        'Small group · max 8 paddlers',
      ],
    },
    sessions: [
      { daysFromToday: 2, time: '07:30', capacity: 8, bookedSeats: 2 },
      { daysFromToday: 3, time: '07:30', capacity: 8, bookedSeats: 4 },
      { daysFromToday: 6, time: '07:30', capacity: 8, bookedSeats: 1 },
    ],
  },
];

async function ensureDevHostUser(): Promise<string> {
  const { data: listed, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 200,
  });
  if (listError) {
    throw new Error(`Failed to list auth users: ${listError.message}`);
  }

  const existing = listed.users.find(
    (u) => u.email?.toLowerCase() === DEV_HOST_EMAIL.toLowerCase(),
  );
  if (existing) {
    return existing.id;
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email: DEV_HOST_EMAIL,
      password: 'DevHost!Goooodstuff2026',
      email_confirm: true,
      user_metadata: { display_name: DEV_HOST_NAME },
    });

  if (createError || !created.user) {
    throw new Error(
      `Failed to create dev host user: ${createError?.message ?? 'unknown error'}`,
    );
  }
  return created.user.id;
}

async function main() {
  console.log('Seeding goooodstuff dev database...');

  const hostUserId = await ensureDevHostUser();

  const { error: profileError } = await admin.from('profiles').upsert(
    {
      id: hostUserId,
      display_name: DEV_HOST_NAME,
      email: DEV_HOST_EMAIL,
      contact_phone_or_line: '+66 81 999 0042 / @bkk_makers',
      interests: ['Craft', 'Food', 'Wellness'],
      favorite_neighborhoods: ['Ari', 'Phrom Phong', 'Thonglor'],
      onboarding_completed: true,
    },
    { onConflict: 'id' },
  );
  if (profileError) {
    throw new Error(`Failed to upsert dev profile: ${profileError.message}`);
  }

  const { data: studio, error: studioError } = await admin
    .from('studios')
    .upsert(
      {
        owner_id: hostUserId,
        name: DEV_STUDIO_NAME,
        bio: DEV_STUDIO_BIO,
        primary_neighborhood: 'Ari',
        teaching_categories: [
          'Craft',
          'Food',
          'Social',
          'Wellness',
          'Culture',
          'Outdoor',
        ],
        custom_categories: ['Ceramics', 'Natural Wine'],
        verification_status: 'approved',
        rejection_note: null,
        verified_at: new Date().toISOString(),
      },
      { onConflict: 'owner_id' },
    )
    .select('id, name, verification_status')
    .single();

  if (studioError || !studio) {
    throw new Error(
      `Failed to upsert dev studio: ${studioError?.message ?? 'unknown error'}`,
    );
  }

  console.log(`Verified dev studio ready: ${studio.name} (${studio.id})`);

  const promptPayQrUrl = await uploadDevPromptPayQr(hostUserId);

  let totalSessions = 0;

  for (const spec of SEED_LISTINGS) {
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .upsert(
        {
          studio_id: studio.id,
          slug: spec.slug,
          title: spec.title,
          tagline: spec.tagline,
          category: spec.category,
          custom_category_label: spec.custom_category_label ?? null,
          neighborhood: spec.neighborhood,
          meeting_point: spec.meeting_point,
          meeting_note: spec.meeting_note,
          level: spec.level,
          price: spec.price,
          youth_allowed: spec.youth_allowed,
          youth_price: spec.youth_price,
          youth_note: spec.youth_note,
          duration_hours: spec.duration_hours,
          max_group_size: spec.max_group_size,
          cancellation_policy: spec.cancellation_policy,
          images: spec.images,
          about: spec.about,
          promptpay_qr_url: spec.price > 0 ? promptPayQrUrl : null,
          promptpay_account_name: DEV_STUDIO_NAME,
          promptpay_id: '081-999-0042',
          status: 'published',
          rating_avg: spec.rating_avg,
          review_count: spec.review_count,
        },
        { onConflict: 'slug' },
      )
      .select('id, slug, title')
      .single();

    if (listingError || !listing) {
      throw new Error(
        `Failed to upsert listing "${spec.slug}": ${listingError?.message ?? 'unknown error'}`,
      );
    }

    // Replace sessions idempotently for this seeded dev listing
    const { error: delError } = await admin
      .from('sessions')
      .delete()
      .eq('listing_id', listing.id);
    if (delError) {
      throw new Error(
        `Failed to clear old sessions for "${spec.slug}": ${delError.message}`,
      );
    }

    const sessionRows = spec.sessions.map((s) => {
      const { starts_at, ends_at } = buildBangkokTimestamptz(
        s.daysFromToday,
        s.time,
        spec.duration_hours,
      );
      return {
        listing_id: listing.id,
        starts_at,
        ends_at,
        capacity: s.capacity,
        booked_seats: s.bookedSeats,
        status: s.bookedSeats >= s.capacity ? 'full' : 'open',
      };
    });

    const { error: sessError } = await admin
      .from('sessions')
      .insert(sessionRows);
    if (sessError) {
      throw new Error(
        `Failed to insert sessions for "${spec.slug}": ${sessError.message}`,
      );
    }
    totalSessions += sessionRows.length;
    console.log(
      `  ✓ ${listing.slug} (${sessionRows.length} upcoming sessions)`,
    );
  }

  console.log(
    `Done! Seeded ${SEED_LISTINGS.length} published Bangkok Listings and ${totalSessions} upcoming Sessions.`,
  );
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
