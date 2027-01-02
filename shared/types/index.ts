export type ListingCategory =
  | 'Craft'
  | 'Food'
  | 'Culture'
  | 'Wellness'
  | 'Outdoor'
  | 'Social'
  | 'Kids'
  | 'Other';
export type TimeOfDay = 'Morning' | 'Afternoon' | 'Evening';

export type BudgetTier = '฿' | '฿฿' | '฿฿฿';

export type DurationBucket = 'Under 1 hr' | '1–2 hr' | '2+ hr';

export type SortOption = 'for-you' | 'top-rated' | 'price-low' | 'soonest';

export type UserRole = 'guest' | 'host';

export type ListingStatus = 'published' | 'paused';
export type CancellationPolicy =
  | 'free_24h'
  | 'reschedule_48h'
  | 'non_refundable';

export interface PricingOption {
  id: string;
  name: string;
  price: number;
  seatsPerUnit: number;
  description?: string;
}

export interface SelectedBookingOption {
  id: string;
  name: string;
  unitPrice: number;
  seatsPerUnit: number;
  quantity: number;
}

export interface SelectedBookingOptionInput {
  id: string;
  quantity: number;
}

export type ScheduleMode = 'fixed' | 'weekly' | 'monthly';
export type WeeklyWindowPreset = '2w' | '4w' | '8w' | 'custom';
export type MonthlyKind = 'day_of_month' | 'nth_weekday';
export type MonthlyMonthsAhead = 2 | 3 | 6;
export type NthWeekdayOrdinal = 1 | 2 | 3 | 4 | -1;

export interface ListingScheduleConfig {
  mode?: ScheduleMode | 'recurring';
  daysOfWeek?: number[];
  times?: string[];
  windowPreset?: WeeklyWindowPreset;
  startDate?: string;
  endDate?: string;
  excludedDates?: string[];
  monthlyKind?: MonthlyKind;
  dayOfMonth?: number;
  nthWeek?: NthWeekdayOrdinal;
  weekday?: number;
  monthsAhead?: MonthlyMonthsAhead;
  capacity?: number;
}

export type SessionStatus = 'open' | 'full' | 'cancelled';

export interface HostSessionInput {
  id?: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  status?: SessionStatus;
}

export interface Session {
  id: string;
  listingId: string;
  startsAt: string;
  endsAt: string;
  /** Bangkok local date YYYY-MM-DD */
  dateIso: string;
  /** Bangkok local start time HH:mm */
  startTime: string;
  /** Bangkok local end time HH:mm */
  endTime: string;
  capacity: number;
  bookedSeats: number;
  remainingSeats: number;
  status: SessionStatus;
  cancelReason?: string | null;
  /** Set only on the owning Host's reads; tells a Host mark apart from sold out */
  hostMarkedFull?: boolean;
}

export type PromptPayTargetType =
  | 'phone'
  | 'national_id'
  | 'ewallet'
  | 'biller';

export interface PromptPayTarget {
  type: PromptPayTargetType;
  target: string;
}

export interface PromptPayQrConfig {
  id?: string;
  qrImageUrl: string;
  accountName?: string;
  // Mirror of the decoded target, kept for screens that read the old column
  promptPayId?: string;
  // Decoded from the QR at upload; absent when the QR was unreadable
  promptPayTarget?: PromptPayTarget;
  // A national ID comes masked to a payer: shown, never copied
  promptPayIdMasked?: boolean;
}

export interface ListingImage {
  url: string;
  alt: string;
  caption?: string;
}

export type ListingVideoPlatform = 'tiktok' | 'instagram';

// A public TikTok video, TikTok photo post or Instagram Reel embedded on a Listing (GLOSSARY: Listing Video)
export interface ListingVideo {
  platform: ListingVideoPlatform;
  id: string;
}

export interface PresetCoverPhoto extends ListingImage {
  key: string;
  category: ListingCategory;
}

export interface ListingReview {
  id: string;
  author: string;
  initials: string;
  rating: number;
  createdAt: string;
  text: string;
}

export interface ListingAboutStep {
  title: string;
  description: string;
}

export interface ListingAbout {
  intro: string;
  steps: ListingAboutStep[];
  included: string[];
  takeHome?: string;
  goodToKnow: string[];
}

export interface MapPin {
  lat: number;
  lng: number;
}

export interface Listing {
  /** Postgres UUID when loaded from Supabase */
  id?: string;
  /** Owning Studio UUID when loaded from Supabase */
  studioId?: string;
  /** The owning Studio's link name; only the detail read carries it */
  studioSlug?: string;
  studioVerificationStatus?: StudioVerificationStatus;
  slug: string;
  title: string;
  tagline: string;
  category: ListingCategory;
  categories?: ListingCategory[];
  customCategoryLabel?: string;
  customCategories?: string[];
  neighborhood: string;
  meetingPoint: string;
  meetingNote?: string;
  googleMapsUrl?: string;
  venuePin?: MapPin;
  highlights?: string[];
  pricingOptions?: PricingOption[];
  scheduleConfig?: ListingScheduleConfig | null;
  hostName: string;
  hostBio: string;
  hostIds?: string[];
  price: number;
  youthPrice: number;
  youthAllowed: boolean;
  youthNote?: string;
  budgetTier: BudgetTier;
  durationHours: number;
  durationLabel: string;
  durationBucket: DurationBucket;
  maxGroupSize: number;
  groupSizeLabel: string;
  rating: number;
  reviewCount: number;
  distanceKm: number;
  featuredSpan?: boolean;
  timeOfDay: TimeOfDay;
  nextSlot: { dateIso: string; time: string } | null;
  defaultDate: string;
  defaultTime: string;
  /** Map of ISO date (YYYY-MM-DD) -> list of start times (HH:mm) derived from open Sessions */
  slots: Record<string, string[]>;
  /** Upcoming non-cancelled Sessions from Postgres */
  sessions?: Session[];
  /** Soonest upcoming Session (preferring open sessions with seats left) */
  nextSession?: Session;
  /** Live remaining seats for the soonest open Session (or total open seats) */
  remainingSeats?: number;
  /** Relative map coordinates in percent (0–100) for Bangkok map view */
  mapPos: { x: number; y: number };
  images: ListingImage[];
  video?: ListingVideo;
  about: ListingAbout;
  reviews: ListingReview[];
  cancellationPolicy: string;
  cancellationPolicyCode?: CancellationPolicy;
  level?: string;
  isHostCreated?: boolean;
  status?: ListingStatus;
  createdAt?: string;
  promptPayQr?: PromptPayQrConfig;
  /** Loaded for the Discover card only: detail fields are empty, fetch by slug for the full Listing */
  cardOnly?: boolean;
}

// My Bookings tab of a local Booking, not a Booking Status (see GLOSSARY.md)
export type BookingTab = 'upcoming' | 'completed' | 'cancelled';

export type PaymentMethod = 'promptpay' | 'free' | 'walk_in';

// Old saved bookings can still hold these values (ADR 0001)
export type LegacyPaymentMethod = 'card' | 'apple-pay' | 'paypal';

export interface Booking {
  id: string;
  ticketCode: string;
  activitySlug: string;
  activityTitle: string;
  activityImage: string;
  category: ListingCategory;
  customCategoryLabel?: string;
  neighborhood: string;
  meetingPoint: string;
  hostName: string;
  date: string; // ISO YYYY-MM-DD
  time: string; // HH:mm
  durationLabel: string;
  adults: number;
  youths: number;
  unitAdultPrice: number;
  unitYouthPrice: number;
  totalPrice: number;
  selectedOptions?: SelectedBookingOption[];
  guestName: string;
  guestEmail?: string;
  guestPhone?: string;
  guestContact?: string;
  notes?: string;
  guestNote?: string;
  isWalkIn?: boolean;
  paymentMethod: PaymentMethod | LegacyPaymentMethod;
  cardLast4?: string;
  status: BookingTab;
  checkedIn?: boolean;
  checkedInAt?: string;
  createdAt: string;
}

export interface CreateHostListingInput {
  title: string;
  category: ListingCategory;
  categories?: ListingCategory[];
  customCategoryLabel?: string;
  customCategories?: string[];
  hostName: string;
  hostBio?: string;
  hostIds?: string[];
  neighborhood: string;
  meetingPoint: string;
  meetingNote?: string;
  googleMapsUrl?: string;
  highlights?: string[];
  tagline: string;
  level?: string;
  price: number;
  youthAllowed: boolean;
  youthNote?: string;
  durationHours: number;
  maxGroupSize: number;
  mapPos: { x: number; y: number };
  images: ListingImage[];
  slots: Record<string, string[]>;
  about: ListingAbout;
  cancellationPolicy?: string;
  status: ListingStatus;
  promptPayQr?: PromptPayQrConfig;
}

export interface FilterState {
  search: string;
  selectedDate: string | null;
  categories: ListingCategory[];
  timeOfDay: TimeOfDay[];
  budgetTiers: BudgetTier[];
  durationBuckets: DurationBucket[];
  sortBy: SortOption;
}

export interface SignUpOnboardingInput {
  name: string;
  email?: string;
  contact?: string;
  role: UserRole;
  interests: ListingCategory[];
  customCategories?: string[];
  savedAreas: string[];
}

export interface StudioAddress {
  line1: string;
  line2?: string;
  city: string;
  postalCode: string;
}

export interface StudioHostMember {
  id: string;
  name: string;
  bio: string;
  photoUrl?: string;
  isOwner?: boolean;
}

export type StudioVerificationStatus =
  | 'unverified'
  | 'pending'
  | 'approved'
  | 'rejected';

export interface SubmitStudioVerificationInput {
  verificationLink: string;
  verificationNote?: string | null;
  contact?: string;
}

export interface UserProfile {
  id?: string;
  name: string;
  tagline: string;
  email: string;
  phone: string;
  contact?: string;
  role?: UserRole;
  isAdmin?: boolean;
  studioId?: string;
  studioName?: string;
  studioAddress?: StudioAddress;
  hostBio?: string;
  defaultMeetingPoint?: string;
  defaultMeetingNote?: string;
  defaultGoogleMapsUrl?: string;
  hostContact?: string;
  studioVerificationStatus?: StudioVerificationStatus;
  studioVerificationLink?: string;
  studioVerificationNote?: string | null;
  studioRejectionNote?: string | null;
  isAuthenticated?: boolean;
  interests: ListingCategory[];
  customCategories?: string[];
  savedAreas: string[];
  onboardingCompleted: boolean;
}

export interface AnalyticsConsent {
  choice: 'accepted' | 'declined';
  at: string;
  version: number;
}
