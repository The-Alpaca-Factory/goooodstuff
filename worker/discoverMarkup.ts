import { ALL_CATEGORIES } from '../shared/data/listings';
import type { Language } from '../shared/i18n/language';
import enCommon from '../shared/i18n/locales/en/common';
import thCommon from '../shared/i18n/locales/th/common';
import enDiscover from '../shared/i18n/locales/en/discover';
import thDiscover from '../shared/i18n/locales/th/discover';
import type { Listing, ListingCategory } from '../shared/types';
import {
  formatListingPriceLabel,
  formatSeatsLeft,
} from '../shared/utils/format';
import { neighborhoodLabel } from '../shared/utils/neighborhoodLabel';
import {
  getRemainingSeats,
  getSessionLabelForDate,
} from '../shared/utils/listingCardLabels';
import {
  compareByAvailability,
  compareByTopRated,
} from '../shared/utils/listingSort';
import { getListingPath } from '../shared/utils/navigation';
import { getActivityImageSrcSet } from '../shared/utils/responsiveImage';

// Static copy of the Discover first screen (src/components/discover/DiscoverScreen.tsx).
// tests/unit/worker/discoverMarkup.test.ts renders the React tree and fails when the two differ.

// Only the first row: every injected image starts downloading at once, and each one slows the LCP image on a slow link.
export const FIRST_SCREEN_CARD_COUNT = 2;

const COMMON = { en: enCommon, th: thCommon };
const DISCOVER = { en: enDiscover, th: thDiscover };

function fill(template: string, name: string, value: string | number): string {
  return template.replace(`{{${name}}}`, () => String(value));
}

const ICONS = {
  Menu: {
    name: 'lucide-menu',
    body: '<path d="M4 5h16"></path><path d="M4 12h16"></path><path d="M4 19h16"></path>',
  },
  SlidersHorizontal: {
    name: 'lucide-sliders-horizontal',
    body: '<path d="M10 5H3"></path><path d="M12 19H3"></path><path d="M14 3v4"></path><path d="M16 17v4"></path><path d="M21 12h-9"></path><path d="M21 19h-5"></path><path d="M21 5h-7"></path><path d="M8 10v4"></path><path d="M8 12H3"></path>',
  },
  Search: {
    name: 'lucide-search',
    body: '<path d="m21 21-4.34-4.34"></path><circle cx="11" cy="11" r="8"></circle>',
  },
  Calendar: {
    name: 'lucide-calendar',
    body: '<path d="M8 2v3"></path><path d="M16 2v3"></path><rect x="3" y="3" width="18" height="18" rx="2"></rect><path d="M3 9h18"></path>',
  },
  Palette: {
    name: 'lucide-palette',
    body: '<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"></path><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle>',
  },
  UtensilsCrossed: {
    name: 'lucide-utensils-crossed lucide-fork-knife-crossed',
    body: '<path d="m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8"></path><path d="M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0zm0 0 7 7"></path><path d="m2.1 21.8 6.4-6.3"></path><path d="m19 5-7 7"></path>',
  },
  Landmark: {
    name: 'lucide-landmark',
    body: '<path d="M10 18v-7"></path><path d="M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z"></path><path d="M14 18v-7"></path><path d="M18 18v-7"></path><path d="M3 22h18"></path><path d="M6 18v-7"></path>',
  },
  Flower2: {
    name: 'lucide-flower-2',
    body: '<path d="M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1"></path><circle cx="12" cy="8" r="2"></circle><path d="M12 10v12"></path><path d="M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5"></path><path d="M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5"></path>',
  },
  Mountain: {
    name: 'lucide-mountain',
    body: '<path d="M9.895 2.553a1 1 0 0 0-1.777-.021l-.061.135-6 17A1 1 0 0 0 3 21h18a1 1 0 0 0 .942-1.336l-5-14a1 1 0 0 0-1.717-.296l-1.208 1.993a1 1 0 0 1-1.752-.067z"></path>',
  },
  Users: {
    name: 'lucide-users',
    body: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><path d="M16 3.128a4 4 0 0 1 0 7.744"></path><path d="M22 21v-2a4 4 0 0 0-3-3.87"></path><circle cx="9" cy="7" r="4"></circle>',
  },
  Sparkles: {
    name: 'lucide-sparkles lucide-stars',
    body: '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"></path><path d="M20 2v4"></path><path d="M22 4h-4"></path><circle cx="4" cy="20" r="2"></circle>',
  },
  ToyBrick: {
    name: 'lucide-toy-brick',
    body: '<rect width="18" height="12" x="3" y="8" rx="1"></rect><path d="M10 8V5c0-.6-.4-1-1-1H6a1 1 0 0 0-1 1v3"></path><path d="M19 8V5c0-.6-.4-1-1-1h-3a1 1 0 0 0-1 1v3"></path>',
  },
  ChevronDown: {
    name: 'lucide-chevron-down',
    body: '<path d="m6 9 6 6 6-6"></path>',
  },
  Star: {
    name: 'lucide-star',
    body: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"></path>',
  },
} as const;

type IconName = keyof typeof ICONS;

const CATEGORY_ICON: Record<ListingCategory, IconName> = {
  Craft: 'Palette',
  Food: 'UtensilsCrossed',
  Culture: 'Landmark',
  Wellness: 'Flower2',
  Outdoor: 'Mountain',
  Social: 'Users',
  Kids: 'ToyBrick',
  Other: 'Sparkles',
};

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// Titles, labels and URLs come from hosts, so every dynamic value passes through here.
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

function icon(
  name: IconName,
  size: number,
  strokeWidth: number,
  className = '',
): string {
  const { name: lucideClass, body } = ICONS[name];
  const classes = className
    ? `lucide ${lucideClass} ${className}`
    : `lucide ${lucideClass}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" class="${classes}" aria-hidden="true">${body}</svg>`;
}

// Image URLs are rendered into the page before React runs, so only plain https and app paths are allowed.
function isSafeImageUrl(url: string): boolean {
  return /^\/(?!\/)/.test(url) || url.startsWith('https://');
}

function card(listing: Listing, index: number, language: Language): string {
  const label = getSessionLabelForDate(listing, null, language);
  const seats = getRemainingSeats(listing, null);
  const text = DISCOVER[language];
  const hero = listing.images[0];
  const srcSet = hero?.url ? getActivityImageSrcSet(hero.url) : undefined;
  const image =
    hero?.url && isSafeImageUrl(hero.url)
      ? `<img src="${escapeHtml(hero.url)}"${srcSet ? ` srcset="${escapeHtml(srcSet)}"` : ''} sizes="(min-width: 448px) 200px, 45vw" alt="${escapeHtml(hero.alt ?? '')}" loading="${index < 2 ? 'eager' : 'lazy'}"${index === 0 ? ' fetchpriority="high"' : ''} decoding="async" width="1200" height="900" class="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"/>`
      : '';
  const seatsHtml =
    seats === null
      ? ''
      : `<p class="mt-0.5 truncate text-[11px] font-semibold ${seats === 0 ? 'text-destructive' : 'text-foreground/75'}">${escapeHtml(formatSeatsLeft(seats, language))}</p>`;
  const rating =
    listing.rating > 0 ? listing.rating.toFixed(1) : text.newRating;
  const category =
    listing.customCategoryLabel?.trim() ||
    COMMON[language].category[listing.category];
  return (
    `<a class="group flex flex-col overflow-hidden rounded-[24px] bg-secondary/75 transition-all duration-200 hover:bg-secondary active:scale-[0.985]" href="${escapeHtml(getListingPath(listing.slug))}">` +
    `<div class="relative aspect-[4/3] w-full overflow-hidden rounded-[22px] bg-slate-200">${image}` +
    `<span class="absolute left-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-foreground shadow-xs" title="${escapeHtml(category)}">${icon(CATEGORY_ICON[listing.category], 15, 2)}</span>` +
    `</div>` +
    `<div class="flex flex-1 flex-col justify-between px-3 pb-3 pt-2.5"><div>` +
    `<h3 class="gs-title line-clamp-2 text-[18px] text-foreground">${escapeHtml(listing.title)}</h3>` +
    `<p class="mt-0.5 truncate text-[11.5px] font-medium text-muted-foreground">${escapeHtml(neighborhoodLabel(listing.neighborhood, COMMON[language].neighborhood))} · ${escapeHtml(label)}</p>` +
    `${seatsHtml}</div>` +
    `<div class="mt-2.5 flex items-center justify-between gap-1"><span class="text-[13.5px] font-bold text-foreground">${escapeHtml(formatListingPriceLabel(listing, language))}</span>` +
    `<span class="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-slate-600">${icon('Star', 11, 2, 'fill-slate-500 text-slate-500')}${escapeHtml(rating)}</span></div>` +
    `</div></a>`
  );
}

function categoryChip(category: ListingCategory, language: Language): string {
  return `<button type="button" aria-pressed="false" class="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition active:scale-95 border-border bg-white text-foreground hover:border-[var(--ink)]/40">${icon(CATEGORY_ICON[category], 14, 2, 'text-muted-foreground')}<span>${escapeHtml(COMMON[language].category[category])}</span></button>`;
}

export function pickFirstScreenListings(listings: Listing[]): Listing[] {
  return [...listings]
    .sort((a, b) => compareByAvailability(a, b) || compareByTopRated(a, b))
    .slice(0, FIRST_SCREEN_CARD_COUNT);
}

// Markup for the default Discover state (no search, date or filters, Top rated sort).
export function renderDiscoverFirstScreen(
  allListings: Listing[],
  language: Language = 'en',
): string {
  const cards = pickFirstScreenListings(allListings);
  const text = DISCOVER[language];
  const t = (value: string) => escapeHtml(value);
  const categories: ListingCategory[] = allListings.some(
    (listing) => listing.category === 'Other',
  )
    ? [...ALL_CATEGORIES, 'Other']
    : ALL_CATEGORIES;
  const count = allListings.length;
  const grid =
    cards.length > 0
      ? `<div class="grid grid-cols-2 gap-3.5">${cards.map((listing, index) => card(listing, index, language)).join('')}</div>`
      : '';
  return (
    `<div class="min-h-[var(--app-height,100dvh)] w-full bg-neutral-100/90 sm:flex sm:items-center sm:justify-center"><div class="relative mx-auto flex h-[var(--app-height,100dvh)] w-full max-w-md flex-col overflow-hidden bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-foreground sm:border-x sm:border-border sm:shadow-[0_24px_64px_-24px_rgba(15,23,42,0.18)]">` +
    `<div class="relative flex flex-1 flex-col overflow-hidden bg-background">` +
    `<header class="flex shrink-0 items-center justify-between px-4 pb-2.5 pt-3.5">` +
    `<button type="button" aria-label="${escapeHtml(COMMON[language].openMenu)}" class="flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95">${icon('Menu', 22, 2)}</button>` +
    `<h1 class="gs-title text-[27px] text-foreground">${t(text.title)}</h1>` +
    `<div class="flex items-center gap-2"><button type="button" aria-label="${t(text.openFilters)}" class="relative flex h-10 w-10 items-center justify-center rounded-full border transition active:scale-95 border-border bg-background text-foreground hover:bg-secondary">${icon('SlidersHorizontal', 17, 2)}</button></div>` +
    `</header>` +
    `<div class="flex shrink-0 items-center gap-2.5 px-4 pb-3"><div class="relative flex-1">${icon('Search', 17, 2, 'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground')}` +
    `<input type="text" id="discover-search" placeholder="${t(text.searchPlaceholder)}" aria-label="${t(text.searchLabel)}" class="h-11 w-full rounded-full border border-border bg-white pl-10 pr-9 text-sm text-foreground placeholder:text-muted-foreground transition focus:border-ink/40 focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/35 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground" name="search" value=""/></div>` +
    `<button type="button" aria-label="${t(text.chooseDate)}" aria-expanded="false" class="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition active:scale-95 border-border bg-background text-foreground hover:bg-secondary/70">${icon('Calendar', 18, 1.9)}</button></div>` +
    `<div role="region" aria-label="${t(text.filterByCategory)}" class="shrink-0 border-b border-border/60 pb-3"><div class="no-scrollbar flex items-center gap-2 overflow-x-auto px-4">` +
    `<button type="button" aria-pressed="true" class="h-9 shrink-0 rounded-full border px-4 text-xs font-bold transition active:scale-95 border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs">${t(text.allCategories)}</button>` +
    `${categories.map((category) => categoryChip(category, language)).join('')}</div></div>` +
    `<main class="flex-1 overflow-y-auto px-4 pb-8 pt-3.5"><div class="mb-3.5 flex items-end justify-between gap-3"><div class="min-w-0">` +
    `<h2 class="gs-title text-[22px] leading-tight text-foreground">${t(text.anyDate)}</h2>` +
    `<p class="mt-0.5 truncate text-xs font-medium text-muted-foreground">${t(text.allListings)} · ${t(fill(count === 1 ? text.listingCount_one : text.listingCount_other, 'count', count))}</p></div>` +
    `<div class="shrink-0"><div class="relative inline-block"><button type="button" aria-haspopup="listbox" aria-expanded="false" aria-label="${t(fill(text.sortActivities, 'sort', text.sort['top-rated']))}" class="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-3.5 py-1.5 text-[13px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-secondary/60 active:scale-[0.98]"><span>${t(text.sort['top-rated'])}</span>${icon('ChevronDown', 14, 2.2, 'text-slate-500 transition-transform duration-150')}</button></div></div></div>` +
    `${grid}</main></div></div></div>`
  );
}
