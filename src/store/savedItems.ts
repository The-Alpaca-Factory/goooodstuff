import type {
  Booking,
  BookingTab,
  BudgetTier,
  DurationBucket,
  LegacyPaymentMethod,
  Listing,
  ListingAbout,
  ListingAboutStep,
  ListingCategory,
  ListingImage,
  ListingReview,
  PaymentMethod,
  PromptPayQrConfig,
  PromptPayTarget,
  Session,
  TimeOfDay,
} from '../types';
import { ALL_CATEGORIES } from '../data/listings';
import { normalizePaymentMethod } from '../utils/payment';
import { migrateLegacyActivityImageUrl } from '../utils/url';

type Raw = Record<string, unknown>;

function sanitizePromptPayTarget(raw: unknown): PromptPayTarget | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { type, target } = raw as Partial<PromptPayTarget>;
  const types = ['phone', 'national_id', 'ewallet', 'biller'];
  if (typeof type !== 'string' || !types.includes(type)) return undefined;
  if (typeof target !== 'string' || !target.trim()) return undefined;
  return { type: type as PromptPayTarget['type'], target: target.trim() };
}

export function sanitizePromptPayQr(
  raw: unknown,
): PromptPayQrConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<PromptPayQrConfig>;
  const qrImageUrl =
    typeof candidate.qrImageUrl === 'string' ? candidate.qrImageUrl.trim() : '';
  if (!qrImageUrl) return undefined;
  const accountName =
    typeof candidate.accountName === 'string' && candidate.accountName.trim()
      ? candidate.accountName.trim()
      : undefined;
  const promptPayId =
    typeof candidate.promptPayId === 'string' && candidate.promptPayId.trim()
      ? candidate.promptPayId.trim()
      : undefined;
  const promptPayTarget = sanitizePromptPayTarget(candidate.promptPayTarget);
  return {
    qrImageUrl,
    ...(accountName ? { accountName } : {}),
    ...(promptPayId ? { promptPayId } : {}),
    ...(promptPayTarget ? { promptPayTarget } : {}),
  };
}

const BOOKING_TABS: BookingTab[] = ['upcoming', 'completed', 'cancelled'];
const SAVED_PAYMENT_METHODS: (PaymentMethod | LegacyPaymentMethod)[] = [
  'promptpay',
  'free',
  'walk_in',
  'card',
  'apple-pay',
  'paypal',
];
const BUDGET_TIERS: BudgetTier[] = ['฿', '฿฿', '฿฿฿'];
const DURATION_BUCKETS: DurationBucket[] = ['Under 1 hr', '1–2 hr', '2+ hr'];
const TIMES_OF_DAY: TimeOfDay[] = ['Morning', 'Afternoon', 'Evening'];
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

function isObject(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function optStr(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function nonEmptyStr(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function strList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
}

function category(value: unknown): ListingCategory {
  return oneOf(value, ALL_CATEGORIES, 'Other');
}

// Old saved bookings keep their legacy method so the label still shows it
function paymentMethod(value: unknown): Booking['paymentMethod'] {
  return SAVED_PAYMENT_METHODS.includes(value as PaymentMethod)
    ? (value as Booking['paymentMethod'])
    : normalizePaymentMethod(value);
}

export function sanitizeBooking(raw: unknown): Booking | undefined {
  if (!isObject(raw)) return undefined;
  const id = nonEmptyStr(raw.id);
  const activitySlug = nonEmptyStr(raw.activitySlug);
  const date =
    typeof raw.date === 'string' && DATE_ISO.test(raw.date)
      ? raw.date
      : undefined;
  const time = nonEmptyStr(raw.time);
  if (!id || !activitySlug || !date || !time) return undefined;

  return {
    ...raw,
    id,
    ticketCode: str(raw.ticketCode, id),
    activitySlug,
    activityTitle: str(raw.activityTitle),
    activityImage: migrateLegacyActivityImageUrl(str(raw.activityImage)),
    category: category(raw.category),
    customCategoryLabel: optStr(raw.customCategoryLabel),
    neighborhood: str(raw.neighborhood),
    meetingPoint: str(raw.meetingPoint),
    hostName: str(raw.hostName),
    date,
    time,
    durationLabel: str(raw.durationLabel),
    adults: num(raw.adults),
    youths: num(raw.youths),
    unitAdultPrice: num(raw.unitAdultPrice),
    unitYouthPrice: num(raw.unitYouthPrice),
    totalPrice: num(raw.totalPrice),
    guestName: str(raw.guestName),
    guestEmail: optStr(raw.guestEmail),
    guestPhone: optStr(raw.guestPhone),
    guestContact: optStr(raw.guestContact),
    notes: optStr(raw.notes),
    guestNote: optStr(raw.guestNote),
    isWalkIn: typeof raw.isWalkIn === 'boolean' ? raw.isWalkIn : undefined,
    paymentMethod: paymentMethod(raw.paymentMethod),
    cardLast4: optStr(raw.cardLast4),
    status: oneOf(raw.status, BOOKING_TABS, 'upcoming'),
    checkedIn: typeof raw.checkedIn === 'boolean' ? raw.checkedIn : undefined,
    checkedInAt: optStr(raw.checkedInAt),
    createdAt: str(raw.createdAt),
  };
}

function sanitizeSlots(value: unknown): Record<string, string[]> {
  if (!isObject(value)) return {};
  const slots: Record<string, string[]> = {};
  for (const [date, times] of Object.entries(value)) {
    const list = strList(times);
    if (DATE_ISO.test(date) && list.length > 0) slots[date] = list;
  }
  return slots;
}

function sanitizeImages(value: unknown): ListingImage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): ListingImage[] => {
    if (!isObject(item)) return [];
    const rawUrl = nonEmptyStr(item.url);
    if (!rawUrl) return [];
    const url = migrateLegacyActivityImageUrl(rawUrl);
    const caption = optStr(item.caption);
    return [{ url, alt: str(item.alt), ...(caption ? { caption } : {}) }];
  });
}

function sanitizeAbout(value: unknown): ListingAbout {
  const about = isObject(value) ? value : {};
  const steps = Array.isArray(about.steps)
    ? about.steps.flatMap((step): ListingAboutStep[] =>
        isObject(step)
          ? [{ title: str(step.title), description: str(step.description) }]
          : [],
      )
    : [];
  const takeHome = optStr(about.takeHome);
  return {
    intro: str(about.intro),
    steps,
    included: strList(about.included),
    ...(takeHome ? { takeHome } : {}),
    goodToKnow: strList(about.goodToKnow),
  };
}

function sanitizeReviews(value: unknown): ListingReview[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): ListingReview[] =>
    isObject(item)
      ? [
          {
            id: str(item.id),
            author: str(item.author),
            initials: str(item.initials),
            rating: num(item.rating),
            date: str(item.date),
            text: str(item.text),
          },
        ]
      : [],
  );
}

function isSession(value: unknown): value is Session {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.dateIso === 'string' &&
    typeof value.startTime === 'string' &&
    typeof value.status === 'string'
  );
}

export function sanitizeHostWorkshop(raw: unknown): Listing | undefined {
  if (!isObject(raw)) return undefined;
  const slug = nonEmptyStr(raw.slug);
  const title = nonEmptyStr(raw.title);
  const images = sanitizeImages(raw.images);
  if (!slug || !title || images.length === 0) return undefined;

  const mapPos = isObject(raw.mapPos) ? raw.mapPos : {};
  const sessions = Array.isArray(raw.sessions)
    ? raw.sessions.filter(isSession)
    : undefined;
  const promptPayQr = sanitizePromptPayQr(raw.promptPayQr);

  const workshop: Listing = {
    ...raw,
    id: optStr(raw.id),
    studioId: optStr(raw.studioId),
    slug,
    title,
    tagline: str(raw.tagline),
    category: category(raw.category),
    customCategoryLabel: optStr(raw.customCategoryLabel),
    neighborhood: str(raw.neighborhood),
    meetingPoint: str(raw.meetingPoint),
    meetingNote: optStr(raw.meetingNote),
    hostName: str(raw.hostName),
    hostBio: str(raw.hostBio),
    price: num(raw.price),
    youthPrice: num(raw.youthPrice, num(raw.price)),
    youthAllowed:
      typeof raw.youthAllowed === 'boolean' ? raw.youthAllowed : false,
    youthNote: optStr(raw.youthNote),
    budgetTier: oneOf(raw.budgetTier, BUDGET_TIERS, '฿'),
    durationHours: num(raw.durationHours, 2),
    durationLabel: str(raw.durationLabel),
    durationBucket: oneOf(raw.durationBucket, DURATION_BUCKETS, '1–2 hr'),
    maxGroupSize: num(raw.maxGroupSize, 8),
    groupSizeLabel: str(raw.groupSizeLabel),
    rating: num(raw.rating),
    reviewCount: num(raw.reviewCount),
    distanceKm: num(raw.distanceKm, 1),
    timeOfDay: oneOf(raw.timeOfDay, TIMES_OF_DAY, 'Afternoon'),
    nextSlotLabel: str(raw.nextSlotLabel),
    defaultDate: str(raw.defaultDate),
    defaultTime: str(raw.defaultTime),
    slots: sanitizeSlots(raw.slots),
    sessions,
    nextSession: isSession(raw.nextSession) ? raw.nextSession : undefined,
    remainingSeats:
      typeof raw.remainingSeats === 'number' ? raw.remainingSeats : undefined,
    mapPos: { x: num(mapPos.x, 50), y: num(mapPos.y, 50) },
    images,
    about: sanitizeAbout(raw.about),
    reviews: sanitizeReviews(raw.reviews),
    cancellationPolicy: str(raw.cancellationPolicy),
    level: optStr(raw.level),
    createdAt: optStr(raw.createdAt),
    promptPayQr,
  };
  return workshop;
}

export function sanitizeList<T>(
  raw: unknown,
  sanitize: (item: unknown) => T | undefined,
): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const clean = sanitize(item);
    return clean ? [clean] : [];
  });
}
