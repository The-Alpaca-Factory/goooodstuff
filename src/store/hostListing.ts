import { DISCOVER_DATES, getPresetPhotoForCategory } from '../data/listings';
import type {
  BudgetTier,
  CreateHostListingInput,
  DurationBucket,
  Listing,
  ListingCategory,
  ListingImage,
  TimeOfDay,
} from '../types';
import { sanitizePromptPayQr } from './savedItems';

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function computeBudgetTier(price: number): BudgetTier {
  if (price <= 600) return '฿';
  if (price <= 1050) return '฿฿';
  return '฿฿฿';
}

export function computeDurationLabel(hours: number): string {
  if (hours < 1) {
    return `${Math.max(15, Math.round(hours * 60))} min`;
  }
  if (hours === 1) return '1 hr';
  return `${Number.isInteger(hours) ? hours : Number(hours.toFixed(1))} hrs`;
}

export function computeDurationBucket(hours: number): DurationBucket {
  if (hours <= 1) return 'Under 1 hr';
  if (hours <= 2) return '1–2 hr';
  return '2+ hr';
}

export function computeTimeOfDay(timeStr: string): TimeOfDay {
  const hour = Number.parseInt(timeStr.split(':')[0] ?? '14', 10);
  if (Number.isNaN(hour)) return 'Afternoon';
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Evening';
}

export function formatNextSessionLabel(
  dateIso: string,
  timeStr: string,
): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length === 3 && !parts.some((n) => Number.isNaN(n))) {
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return `${WEEKDAYS_SHORT[d.getDay()]} ${timeStr}`;
  }
  return timeStr;
}

export function normalizeSessionTimes(
  rawSessionTimes: Record<string, string[]>,
): Record<string, string[]> {
  const cleaned: Record<string, string[]> = {};
  for (const [dateIso, times] of Object.entries(rawSessionTimes)) {
    if (!dateIso || !Array.isArray(times)) continue;
    const validTimes = Array.from(
      new Set(times.map((t) => t.trim()).filter(Boolean)),
    ).sort();
    if (validTimes.length > 0) {
      cleaned[dateIso] = validTimes;
    }
  }
  if (Object.keys(cleaned).length === 0) {
    const fallbackDate = DISCOVER_DATES[0]?.iso ?? '2026-08-20';
    cleaned[fallbackDate] = ['14:00'];
  }
  return cleaned;
}

function getFallbackImageForCategory(
  category: ListingCategory,
  title: string,
): ListingImage {
  return getPresetPhotoForCategory(category, title);
}

export function buildHostListing(
  slug: string,
  input: CreateHostListingInput,
  existing?: Listing,
): Listing {
  const cleanTitle = input.title.trim() || 'Untitled Workshop';
  const cleanPrice = Math.max(0, Math.round(input.price));
  const cleanDuration = Math.max(0.5, input.durationHours || 2);
  const cleanMaxGroup = Math.max(1, Math.round(input.maxGroupSize || 8));
  const cleanSessionTimes = normalizeSessionTimes(input.slots);
  const sortedDates = Object.keys(cleanSessionTimes).sort();
  const defaultDate = sortedDates[0] ?? DISCOVER_DATES[0]?.iso ?? '2026-08-20';
  const defaultTime = cleanSessionTimes[defaultDate]?.[0] ?? '14:00';

  const validImages = input.images.filter((img) => img.url && img.url.trim());
  const images: ListingImage[] =
    validImages.length > 0
      ? validImages
      : [getFallbackImageForCategory(input.category, cleanTitle)];

  const youthPrice = input.youthAllowed
    ? Math.round(cleanPrice / 2)
    : cleanPrice;

  const mapPos = {
    x: Math.max(5, Math.min(95, input.mapPos?.x ?? 50)),
    y: Math.max(5, Math.min(95, input.mapPos?.y ?? 50)),
  };

  // Keep newly created listings close (0.7–1.3 km) so they match "Near me".
  const distanceKm = Number(
    (
      0.7 + Math.min(0.6, Math.hypot(mapPos.x - 50, mapPos.y - 50) * 0.01)
    ).toFixed(1),
  );

  const neighborhood = input.neighborhood.trim() || 'Bangkok';
  const hostName = input.hostName.trim() || 'Local Host';
  const customCategoryLabel =
    input.category === 'Other'
      ? input.customCategoryLabel?.trim() || undefined
      : undefined;
  const displayCategoryLower = (
    customCategoryLabel || input.category
  ).toLowerCase();

  return {
    slug,
    title: cleanTitle,
    tagline:
      input.tagline.trim() ||
      `Hands-on ${displayCategoryLower} workshop in ${neighborhood}.`,
    category: input.category,
    customCategoryLabel,
    neighborhood,
    meetingPoint: input.meetingPoint.trim() || neighborhood,
    meetingNote: input.meetingNote?.trim() || undefined,
    hostName,
    hostBio:
      input.hostBio?.trim() ||
      `Local ${displayCategoryLower} host sharing hands-on sessions in ${neighborhood}, Bangkok.`,
    price: cleanPrice,
    youthPrice,
    youthAllowed: input.youthAllowed,
    youthNote:
      input.youthNote?.trim() ||
      (input.youthAllowed ? '50% off for ages 8–17' : 'Adults only (18+)'),
    budgetTier: computeBudgetTier(cleanPrice),
    durationHours: cleanDuration,
    durationLabel: computeDurationLabel(cleanDuration),
    durationBucket: computeDurationBucket(cleanDuration),
    maxGroupSize: cleanMaxGroup,
    groupSizeLabel: `Max ${cleanMaxGroup}`,
    rating: existing?.rating ?? 5.0,
    reviewCount: existing?.reviewCount ?? 0,
    distanceKm,
    timeOfDay: computeTimeOfDay(defaultTime),
    nextSlotLabel: formatNextSessionLabel(defaultDate, defaultTime),
    defaultDate,
    defaultTime,
    slots: cleanSessionTimes,
    mapPos,
    images,
    about: {
      intro:
        input.about.intro.trim() ||
        input.tagline.trim() ||
        `Join ${hostName} for a small-group ${cleanTitle} session in ${neighborhood}.`,
      steps: input.about.steps.filter(
        (s) => s.title.trim() || s.description.trim(),
      ),
      included: input.about.included.map((i) => i.trim()).filter(Boolean),
      takeHome: input.about.takeHome?.trim() || undefined,
      goodToKnow: input.about.goodToKnow.map((g) => g.trim()).filter(Boolean),
    },
    reviews: existing?.reviews ?? [],
    cancellationPolicy:
      input.cancellationPolicy?.trim() ||
      'Free cancellation up to 24 hours before start time.',
    level: input.level?.trim() || 'All levels',
    isHostCreated: true,
    status: input.status,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    promptPayQr: sanitizePromptPayQr(input.promptPayQr),
  };
}
