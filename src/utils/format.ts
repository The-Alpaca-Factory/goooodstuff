import type { Language } from '../i18n/language';
import en from '../i18n/locales/en/format';
import th from '../i18n/locales/th/format';
import type { Listing, SelectedBookingOption } from '../types';

const TEXT = { en, th };
const YEAR_OFFSET = { en: 0, th: 543 };

function fill(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => String(values[key]));
}

export function parseIsoDate(iso: string): Date | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day);
}

export function toIsoDate(
  year: number,
  monthIndex: number,
  day: number,
): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatPrice(amount: number, language: Language): string {
  if (amount <= 0) return TEXT[language].free;
  return `฿${Math.round(amount).toLocaleString('en-US')}`;
}

// A lowest price of zero reads "From ฿0", not "From Free"
export function formatFromPrice(amount: number, language: Language): string {
  return fill(TEXT[language].fromPrice, {
    price: amount <= 0 ? '฿0' : formatPrice(amount, language),
  });
}

// Host Studio spells out the amount of a free price
export function formatFreeWithZero(language: Language): string {
  return TEXT[language].freeZero;
}

export function formatFromFree(language: Language): string {
  return fill(TEXT[language].fromPrice, {
    price: formatFreeWithZero(language),
  });
}

export function formatPriceEach(amount: number, language: Language): string {
  return fill(TEXT[language].priceEach, {
    price: formatPrice(amount, language),
  });
}

export function formatAdultUnit(language: Language): string {
  return TEXT[language].adultUnit;
}

export function hasVaryingPackagePrices(
  listing: Pick<Listing, 'pricingOptions'>,
): boolean {
  const options = listing.pricingOptions ?? [];
  if (options.length < 2) return false;
  const prices = options.map((opt) => Math.max(0, Math.round(opt.price)));
  return Math.min(...prices) !== Math.max(...prices);
}

export function formatListingPriceLabel(
  listing: Pick<Listing, 'price' | 'pricingOptions'>,
  language: Language,
): string {
  const options = listing.pricingOptions ?? [];
  if (options.length === 0) {
    return formatPrice(listing.price, language);
  }
  const prices = options.map((opt) => Math.max(0, Math.round(opt.price)));
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  if (minPrice !== maxPrice) {
    return formatFromPrice(minPrice, language);
  }
  return formatPrice(minPrice, language);
}

export function getListingPriceSubtext(
  listing: Pick<Listing, 'pricingOptions'>,
  language: Language,
): string {
  const options = listing.pricingOptions ?? [];
  if (options.length > 1) return TEXT[language].packageOptions;
  if (options.length === 1 && options[0].seatsPerUnit > 1) {
    return TEXT[language].perPackage;
  }
  return TEXT[language].perPerson;
}

// The Listing form saves these English texts, and any other text is the Host's own
export function formatYouthNoteText(note: string, language: Language): string {
  const text = TEXT[language];
  if (note === 'Adults only (18+)') return text.adultsOnly18;
  if (note === 'Kids welcome') return text.kidsWelcome;
  const ages = /^Ages (\d+)(?:\s*[–-]\s*(\d+)|\+)$/.exec(note);
  if (!ages) return note;
  return ages[2]
    ? fill(text.ageRange, { min: ages[1], max: ages[2] })
    : fill(text.ageFrom, { min: ages[1] });
}

// `day` is 0 for Sunday
export function formatWeekday(day: number, language: Language): string {
  return TEXT[language].weekdays[day];
}

export function formatMonthName(
  monthIndex: number,
  language: Language,
): string {
  return TEXT[language].monthsLong[monthIndex];
}

export function formatMonthShort(
  monthIndex: number,
  language: Language,
): string {
  return TEXT[language].months[monthIndex];
}

export function formatMonthTitle(
  year: number,
  monthIndex: number,
  language: Language,
): string {
  return `${TEXT[language].monthsLong[monthIndex]} ${year + YEAR_OFFSET[language]}`;
}

export function formatLongDate(
  year: number,
  monthIndex: number,
  day: number,
  language: Language,
): string {
  return fill(TEXT[language].longDate, {
    day,
    month: TEXT[language].monthsLong[monthIndex],
    year: year + YEAR_OFFSET[language],
  });
}

// Reads the calendar fields in UTC, so the device's time zone cannot move the day
function utcCalendarDate(iso: string): Date | null {
  const d = parseIsoDate(iso);
  return d && new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

function dayAndMonth(utc: Date, language: Language): string {
  const text = TEXT[language];
  return `${text.weekdays[utc.getUTCDay()]} ${utc.getUTCDate()} ${text.months[utc.getUTCMonth()]}`;
}

function fullDate(utc: Date, language: Language): string {
  return `${dayAndMonth(utc, language)} ${utc.getUTCFullYear() + YEAR_OFFSET[language]}`;
}

export function formatDateShort(iso: string, language: Language): string {
  const d = utcCalendarDate(iso);
  return d ? fullDate(d, language) : iso;
}

export function formatDayMonth(iso: string, language: Language): string {
  const d = utcCalendarDate(iso);
  return d ? dayAndMonth(d, language) : iso;
}

// "1–31 Jan", "15 Jan – 14 Feb" or "3 Jan", with no years
export function formatDayRange(
  fromIso: string,
  toIso: string,
  language: Language,
): string {
  const from = utcCalendarDate(fromIso);
  const to = utcCalendarDate(toIso);
  if (!from || !to) return `${fromIso} – ${toIso}`;
  const { months } = TEXT[language];
  const end = `${to.getUTCDate()} ${months[to.getUTCMonth()]}`;
  if (fromIso === toIso) return end;
  return fromIso.slice(0, 7) === toIso.slice(0, 7)
    ? `${from.getUTCDate()}–${end}`
    : `${from.getUTCDate()} ${months[from.getUTCMonth()]} – ${end}`;
}

export function formatSessionBadge(
  dateIso: string,
  time: string,
  language: Language,
): string {
  const d = utcCalendarDate(dateIso);
  return d ? `${formatWeekday(d.getUTCDay(), language)} ${time}` : time;
}

export function formatDatesTba(language: Language): string {
  return TEXT[language].datesTba;
}

export function formatDuration(hours: number, language: Language): string {
  const text = TEXT[language];
  if (hours < 1) {
    return fill(text.durationMinutes, {
      count: Math.max(15, Math.round(hours * 60)),
    });
  }
  if (hours === 1) return fill(text.durationHour, { count: 1 });
  return fill(text.durationHours, {
    count: Number.isInteger(hours) ? hours : Number(hours.toFixed(1)),
  });
}

export function formatSeatsLeft(count: number, language: Language): string {
  if (count <= 0) return TEXT[language].soldOut;
  const text = TEXT[language];
  return fill(count === 1 ? text.seatLeft : text.seatsLeft, { count });
}

export function formatPartySummary(
  party: {
    adults: number;
    youths: number;
    selectedOptions?: SelectedBookingOption[];
  },
  language: Language,
): string {
  const options = party.selectedOptions?.filter((o) => o.quantity > 0) ?? [];
  if (options.length > 0) {
    return options.map((o) => `${o.quantity} × ${o.name}`).join(', ');
  }
  const text = TEXT[language];
  const parts: string[] = [];
  if (party.adults > 0) {
    const template = party.adults === 1 ? text.adultOne : text.adultMany;
    parts.push(fill(template, { count: party.adults }));
  }
  if (party.youths > 0) {
    const template = party.youths === 1 ? text.youthOne : text.youthMany;
    parts.push(fill(template, { count: party.youths }));
  }
  return parts.join(', ') || fill(text.adultOne, { count: 1 });
}

// Thailand has no daylight saving, so a fixed +7 offset equals Asia/Bangkok and needs no Intl or browser locale
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

function parseInstant(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

function bangkokWallClock(date: Date): Date {
  return new Date(date.getTime() + BANGKOK_OFFSET_MS);
}

function bangkokTime(date: Date): string {
  const b = bangkokWallClock(date);
  return `${String(b.getUTCHours()).padStart(2, '0')}:${String(b.getUTCMinutes()).padStart(2, '0')}`;
}

export function formatClockTime(iso?: string): string | null {
  if (!iso) return null;
  const date = parseInstant(iso);
  return date ? bangkokTime(date) : null;
}

export function formatReviewDate(iso: string, language: Language): string {
  const date = parseInstant(iso);
  return date ? fullDate(bangkokWallClock(date), language) : '';
}

export function formatStudioTimestamp(
  iso: string | null | undefined,
  language: Language,
): string {
  if (!iso) return '—';
  const date = parseInstant(iso);
  if (!date) return '—';
  return `${fullDate(bangkokWallClock(date), language)}, ${bangkokTime(date)}`;
}

export function formatTimeAgo(
  unit: 'now' | 'minutes' | 'hours' | 'days',
  count: number,
  language: Language,
): string {
  const text = TEXT[language];
  if (unit === 'now') return text.justNow;
  return fill(text[`${unit}Ago`], { count });
}

// "Saved copy, updated 14:32", or with the day when it is not today
export function formatSavedCopy(
  savedAt: number,
  now: number,
  language: Language,
): string {
  const saved = bangkokWallClock(new Date(savedAt));
  const today = bangkokWallClock(new Date(now));
  const time = bangkokTime(new Date(savedAt));
  const sameDay =
    saved.toISOString().slice(0, 10) === today.toISOString().slice(0, 10);
  const monthName = TEXT[language].months[saved.getUTCMonth()];
  return fill(TEXT[language].savedCopy, {
    when: sameDay ? time : `${saved.getUTCDate()} ${monthName}, ${time}`,
  });
}
