import type { Listing, Session } from '../../shared/types';

export function isSessionOpen(session: Session): boolean {
  return session.status === 'open' && session.remainingSeats > 0;
}

/** The same dates that the date step offers, so a Full Session still counts */
export function hasUpcomingDates(listing: Listing): boolean {
  return (
    (listing.sessions ?? []).some((s) => s.status !== 'cancelled') ||
    Object.values(listing.slots).some((times) => times.length > 0)
  );
}

/** Session picker for the date step. A requested Session that is gone is never replaced by another. */
export function pickInitialSession(
  sessions: Session[],
  params: URLSearchParams,
): { session: Session | null; requestedGone: boolean } {
  const paramSessionId = params.get('sessionId');
  if (paramSessionId) {
    const matched = sessions.find((s) => s.id === paramSessionId) ?? null;
    return { session: matched, requestedGone: !matched };
  }
  return { session: pickByDateAndTime(sessions, params), requestedGone: false };
}

function pickByDateAndTime(
  sessions: Session[],
  params: URLSearchParams,
): Session | null {
  if (sessions.length === 0) return null;
  const paramDate = params.get('date');
  const paramTime = params.get('time');
  if (paramDate && paramTime) {
    const exact = sessions.find(
      (s) => s.dateIso === paramDate && s.startTime === paramTime,
    );
    if (exact) return exact;
  }
  if (paramDate) {
    const onDateOpen = sessions.find(
      (s) => s.dateIso === paramDate && isSessionOpen(s),
    );
    if (onDateOpen) return onDateOpen;
    const onDateAny = sessions.find((s) => s.dateIso === paramDate);
    if (onDateAny) return onDateAny;
  }

  return sessions.find(isSessionOpen) ?? sessions[0] ?? null;
}

export function pickCheckoutSession(
  sessions: Session[],
  params: URLSearchParams,
): Session | null {
  if (sessions.length === 0) return null;
  const paramSessionId = params.get('sessionId');
  if (paramSessionId) {
    const exact = sessions.find((s) => s.id === paramSessionId);
    if (exact) return exact;
  }
  const paramDate = params.get('date');
  const paramTime = params.get('time');
  if (paramDate && paramTime) {
    const matched = sessions.find(
      (s) => s.dateIso === paramDate && s.startTime === paramTime,
    );
    if (matched) return matched;
  }
  return sessions.find(isSessionOpen) ?? sessions[0] ?? null;
}

export function pickCheckoutDate(
  listing: Listing,
  session: Session | null,
  params: URLSearchParams,
): string {
  if (session) return session.dateIso;
  const d = params.get('date');
  if (d && listing.slots[d]?.length) return d;
  return listing.defaultDate;
}

export function pickCheckoutTime(
  listing: Listing,
  session: Session | null,
  date: string,
  params: URLSearchParams,
): string {
  if (session) return session.startTime;
  const t = params.get('time');
  const sessionTimes = listing.slots[date] ?? [];
  if (t && sessionTimes.includes(t)) return t;
  return sessionTimes[0] ?? listing.defaultTime;
}
