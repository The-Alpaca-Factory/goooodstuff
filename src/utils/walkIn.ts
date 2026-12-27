import type { PricingOption, Session } from '../../shared/types';
import {
  buildInitialOptionQuantities,
  clampOptionQuantities,
  type OptionQuantities,
} from './bookingOptions';

export const WALK_IN_NAME_ERROR = 'Please enter the guest’s name';
export const WALK_IN_NO_SESSION_ERROR =
  'Please select a session for this walk-in guest.';

export interface WalkInFormValues {
  guestName: string;
  guestContact: string;
  selectedDate: string;
  selectedSessionId: string;
  adults: number;
  youth: number;
  selectedOptions: OptionQuantities;
  guestNote: string;
  checkInNow: boolean;
}

export function getLiveSessions(sessions: Session[] | undefined): Session[] {
  return (sessions ?? [])
    .filter((s) => s.status !== 'cancelled')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

export function getAvailableDates(liveSessions: Session[]): string[] {
  return Array.from(new Set(liveSessions.map((s) => s.dateIso))).sort();
}

export function getInitialDate(options: {
  defaultDate?: string;
  availableDates: string[];
  liveSessions: Session[];
  listingDefaultDate: string;
}): string {
  const { defaultDate, availableDates, liveSessions, listingDefaultDate } =
    options;
  if (defaultDate && availableDates.includes(defaultDate)) return defaultDate;
  const firstOpen = liveSessions.find((s) => s.remainingSeats > 0);
  if (firstOpen) return firstOpen.dateIso;
  return availableDates[0] ?? listingDefaultDate;
}

export function pickSessionOnDate(
  liveSessions: Session[],
  dateIso: string,
): Session | undefined {
  const onDate = liveSessions.filter((s) => s.dateIso === dateIso);
  return onDate.find((s) => s.remainingSeats > 0) ?? onDate[0];
}

export function buildWalkInValues(
  liveSessions: Session[],
  dateIso: string,
  pricingOptions: readonly PricingOption[] = [],
): WalkInFormValues {
  const initialSession = pickSessionOnDate(liveSessions, dateIso);
  const initialMax = Math.max(0, initialSession?.remainingSeats ?? 0);
  return {
    guestName: '',
    guestContact: '',
    selectedDate: dateIso,
    selectedSessionId: initialSession?.id ?? '',
    adults: 1,
    youth: 0,
    selectedOptions: buildInitialOptionQuantities(
      pricingOptions,
      initialMax,
      null,
    ),
    guestNote: '',
    checkInNow: false,
  };
}

export function optionsAfterSessionChange(
  selectedOptions: OptionQuantities,
  pricingOptions: readonly PricingOption[],
  session: Session | undefined,
): OptionQuantities {
  if (!session || pricingOptions.length === 0) return selectedOptions;
  return clampOptionQuantities(
    selectedOptions,
    pricingOptions,
    Math.max(0, session.remainingSeats),
  );
}

// No fallback: a guest must never move to another Session without the Host choosing it.
export function resolveSelectedSession(
  liveSessions: Session[],
  dateIso: string,
  sessionId: string,
): Session | null {
  return (
    liveSessions.find((s) => s.id === sessionId && s.dateIso === dateIso) ??
    null
  );
}

// Choosing a date keeps at least one adult even when the Session is full; choosing a Session leaves a full one alone.
export function guestsAfterDateChange(
  guests: { adults: number; youth: number },
  session: Session | undefined,
): { adults: number; youth: number } {
  if (!session || guests.adults + guests.youth <= session.remainingSeats) {
    return guests;
  }
  const cap = Math.max(1, session.remainingSeats);
  return { adults: Math.min(guests.adults, cap), youth: 0 };
}

export function guestsAfterSessionChange(
  guests: { adults: number; youth: number },
  session: Session,
): { adults: number; youth: number } {
  if (
    session.remainingSeats > 0 &&
    guests.adults + guests.youth > session.remainingSeats
  ) {
    return {
      adults: Math.min(guests.adults, session.remainingSeats),
      youth: 0,
    };
  }
  return guests;
}

export function getWalkInSeatError(
  session: Session,
  totalGuests: number,
): string | null {
  if (session.remainingSeats >= totalGuests) return null;
  return `Only ${session.remainingSeats} seat${
    session.remainingSeats === 1 ? '' : 's'
  } remaining for this session.`;
}
