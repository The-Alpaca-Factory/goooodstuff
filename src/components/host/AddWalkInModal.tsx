import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { track } from '../../services/analytics';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  UserPlus,
  X,
} from 'lucide-react';
import type { Listing, Booking, Session } from '../../types';
import { formatDateShort, formatPrice } from '../../data/listings';
import { useAppStore } from '../../store/appStore';
import { isSupabaseConfigured } from '../../lib/supabase';
import { addHostWalkInGuest } from '../../services/hostGuestsService';

interface AddWalkInModalProps {
  open: boolean;
  listing: Listing;
  defaultDate?: string;
  onClose: () => void;
  onAdded?: (info: {
    date: string;
    checkedIn: boolean;
    booking?: Booking;
  }) => void;
}

export function AddWalkInModal({
  open,
  listing,
  defaultDate,
  onClose,
  onAdded,
}: AddWalkInModalProps) {
  const { addWalkInGuest, showToast } = useAppStore();

  const useSupabaseRpc =
    isSupabaseConfigured &&
    Boolean(listing.id) &&
    Array.isArray(listing.sessions);

  const liveSessions = useMemo<Session[]>(() => {
    if (!useSupabaseRpc || !listing.sessions) return [];
    return listing.sessions
      .filter((s) => s.status !== 'cancelled')
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }, [useSupabaseRpc, listing.sessions]);

  const availableDates = useMemo(() => {
    if (useSupabaseRpc) {
      const dateSet = new Set<string>(liveSessions.map((s) => s.dateIso));
      return Array.from(dateSet).sort();
    }
    const sessionTimeDates = Object.keys(listing.slots)
      .filter((d) => (listing.slots[d]?.length ?? 0) > 0)
      .sort();
    if (sessionTimeDates.length > 0) return sessionTimeDates;
    return listing.defaultDate ? [listing.defaultDate] : [];
  }, [useSupabaseRpc, liveSessions, listing.slots, listing.defaultDate]);

  const initialDate = useMemo(() => {
    if (defaultDate && availableDates.includes(defaultDate)) {
      return defaultDate;
    }
    if (useSupabaseRpc) {
      const firstOpen = liveSessions.find((s) => s.remainingSeats > 0);
      if (firstOpen) return firstOpen.dateIso;
    }
    return availableDates[0] ?? listing.defaultDate;
  }, [
    defaultDate,
    availableDates,
    useSupabaseRpc,
    liveSessions,
    listing.defaultDate,
  ]);

  const [guestName, setGuestName] = useState('');
  const [guestContact, setGuestContact] = useState('');
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedTime, setSelectedTime] = useState(
    () => listing.slots[initialDate]?.[0] ?? listing.defaultTime,
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [adults, setAdults] = useState(1);
  const [youth, setYouth] = useState(0);
  const [guestNote, setGuestNote] = useState('');
  const [checkInNow, setCheckInNow] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const nextDate = initialDate;
    setGuestName('');
    setGuestContact('');
    setSelectedDate(nextDate);
    setAdults(1);
    setYouth(0);
    setGuestNote('');
    setCheckInNow(false);
    setNameError(null);
    setSubmitError(null);
    setSubmitting(false);

    if (useSupabaseRpc) {
      const sessionsOnDate = liveSessions.filter((s) => s.dateIso === nextDate);
      const preferred =
        sessionsOnDate.find((s) => s.remainingSeats > 0) ?? sessionsOnDate[0];
      setSelectedSessionId(preferred?.id ?? '');
      setSelectedTime(preferred?.startTime ?? listing.defaultTime);
    } else {
      const nextTimes = listing.slots[nextDate] ?? [];
      setSelectedTime(nextTimes[0] ?? listing.defaultTime);
      setSelectedSessionId('');
    }
  }, [
    open,
    initialDate,
    useSupabaseRpc,
    liveSessions,
    listing.slots,
    listing.defaultTime,
  ]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const sessionsForSelectedDate = useSupabaseRpc
    ? liveSessions.filter((s) => s.dateIso === selectedDate)
    : [];

  const selectedLiveSession = useSupabaseRpc
    ? (sessionsForSelectedDate.find((s) => s.id === selectedSessionId) ??
      sessionsForSelectedDate[0] ??
      null)
    : null;

  const sessionStartTimes =
    listing.slots[selectedDate] && listing.slots[selectedDate].length > 0
      ? listing.slots[selectedDate]
      : [listing.defaultTime];

  const maxGuests = useSupabaseRpc
    ? Math.max(0, selectedLiveSession?.remainingSeats ?? 0)
    : Math.max(1, listing.maxGroupSize);

  const totalGuests = adults + youth;
  const liveTotal =
    adults * listing.price +
    (listing.youthAllowed ? youth * listing.youthPrice : 0);

  const handleSelectDate = (dateIso: string) => {
    setSelectedDate(dateIso);
    setSubmitError(null);

    if (useSupabaseRpc) {
      const matching = liveSessions.filter((s) => s.dateIso === dateIso);
      const preferred =
        matching.find((s) => s.remainingSeats > 0) ?? matching[0];
      setSelectedSessionId(preferred?.id ?? '');
      setSelectedTime(preferred?.startTime ?? listing.defaultTime);
      if (preferred && adults + youth > preferred.remainingSeats) {
        const cap = Math.max(1, preferred.remainingSeats);
        setAdults(Math.min(adults, cap));
        setYouth(0);
      }
    } else {
      const nextSessionTimes = listing.slots[dateIso] ?? [];
      if (
        nextSessionTimes.length > 0 &&
        !nextSessionTimes.includes(selectedTime)
      ) {
        setSelectedTime(nextSessionTimes[0]);
      } else if (nextSessionTimes.length === 0) {
        setSelectedTime(listing.defaultTime);
      }
    }
  };

  const handleSelectLiveSession = (session: Session) => {
    setSelectedSessionId(session.id);
    setSelectedTime(session.startTime);
    setSubmitError(null);
    if (session.remainingSeats > 0 && adults + youth > session.remainingSeats) {
      setAdults(Math.min(adults, session.remainingSeats));
      setYouth(0);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedName = guestName.trim();
    if (!trimmedName) {
      setNameError('Please enter the guest’s name');
      return;
    }

    if (useSupabaseRpc) {
      if (!selectedLiveSession) {
        setSubmitError('Please select a session for this walk-in guest.');
        return;
      }
      if (selectedLiveSession.remainingSeats < totalGuests) {
        setSubmitError(
          `Only ${selectedLiveSession.remainingSeats} seat${
            selectedLiveSession.remainingSeats === 1 ? '' : 's'
          } remaining for this session.`,
        );
        return;
      }

      setSubmitting(true);
      const { booking, error } = await addHostWalkInGuest({
        sessionId: selectedLiveSession.id,
        guestName: trimmedName,
        guestContact: guestContact.trim(),
        adults,
        youths: listing.youthAllowed ? youth : 0,
        guestNote: guestNote.trim() || null,
        checkInNow,
      });
      setSubmitting(false);

      if (error || !booking) {
        setSubmitError(
          error || 'Unable to add walk-in guest. Please try again.',
        );
        return;
      }

      if (checkInNow) track('guest_checked_in');
      showToast(
        checkInNow
          ? `Added & checked in ${trimmedName}`
          : `Added Walk-in Guest ${trimmedName}`,
      );
      onAdded?.({ date: selectedLiveSession.dateIso, checkedIn: checkInNow });
      onClose();
      return;
    }

    const created = addWalkInGuest({
      activitySlug: listing.slug,
      guestName: trimmedName,
      guestContact: guestContact.trim() || undefined,
      guestNote: guestNote.trim() || undefined,
      dateIso: selectedDate,
      time: selectedTime || listing.defaultTime,
      adults,
      youth: listing.youthAllowed ? youth : 0,
      checkInNow,
    });

    onAdded?.({
      date: created.date,
      checkedIn: checkInNow,
      booking: created,
    });
    onClose();
  };

  const sessionHasNoCapacity = useSupabaseRpc && maxGuests === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Add walk-in guest"
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center">
        <button
          type="button"
          aria-label="Close modal"
          disabled={submitting}
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />

        <div className="relative z-10 flex max-h-[92vh] w-full flex-col rounded-t-[28px] bg-background shadow-2xl">
          <div className="shrink-0 px-5 pb-3 pt-3">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/20 text-brand-foreground">
                    <UserPlus size={15} aria-hidden="true" />
                  </span>
                  <h2 className="gs-title text-[28px] leading-none text-foreground">
                    Add Walk-in Guest
                  </h2>
                </div>
                <p className="mt-1 truncate text-[13px] text-muted-foreground">
                  {listing.title}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-50"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-1">
              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/6 px-3.5 py-2.5 text-[12px] font-semibold text-destructive"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="walkin-guest-name"
                  className="block text-[13px] font-bold text-foreground"
                >
                  Guest Name <span className="text-destructive">*</span>
                </label>
                <input
                  id="walkin-guest-name"
                  type="text"
                  autoFocus
                  disabled={submitting}
                  value={guestName}
                  onChange={(e) => {
                    setGuestName(e.target.value);
                    if (nameError) setNameError(null);
                  }}
                  placeholder="e.g. Somchai K."
                  className={`mt-1.5 w-full rounded-2xl border bg-white px-4 py-3 text-[14px] text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                    nameError
                      ? 'border-destructive focus:ring-destructive/20'
                      : 'border-border focus:border-ink focus:ring-ink/10'
                  }`}
                />
                {nameError && (
                  <p className="mt-1 text-[12px] font-medium text-destructive">
                    {nameError}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="walkin-guest-contact"
                  className="block text-[13px] font-bold text-foreground"
                >
                  Phone or LINE ID{' '}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </label>
                <input
                  id="walkin-guest-contact"
                  type="text"
                  disabled={submitting}
                  value={guestContact}
                  onChange={(e) => setGuestContact(e.target.value)}
                  placeholder="081-234-5678 or @somchai"
                  className="mt-1.5 w-full rounded-2xl border border-border bg-white px-4 py-3 text-[14px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                />
              </div>

              <div>
                <p className="text-[13px] font-bold text-foreground">
                  Session Date
                </p>
                {availableDates.length === 0 ? (
                  <p className="mt-2 rounded-2xl border border-border bg-secondary/60 px-3.5 py-2.5 text-[12px] text-muted-foreground">
                    No active sessions scheduled yet. Add a session in Edit
                    Workshop first.
                  </p>
                ) : (
                  <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
                    {availableDates.map((dateIso) => {
                      const active = dateIso === selectedDate;
                      return (
                        <button
                          key={dateIso}
                          type="button"
                          disabled={submitting}
                          onClick={() => handleSelectDate(dateIso)}
                          aria-pressed={active}
                          className={`shrink-0 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                            active
                              ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                              : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                          }`}
                        >
                          {formatDateShort(dateIso)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {availableDates.length > 0 && (
                <div>
                  <p className="text-[13px] font-bold text-foreground">
                    Session Time
                  </p>
                  {useSupabaseRpc ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {sessionsForSelectedDate.map((session) => {
                        const active = session.id === selectedLiveSession?.id;
                        const full = session.remainingSeats <= 0;
                        return (
                          <button
                            key={session.id}
                            type="button"
                            disabled={submitting}
                            onClick={() => handleSelectLiveSession(session)}
                            aria-pressed={active}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                              active
                                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                                : full
                                  ? 'border-border/70 bg-secondary/60 text-muted-foreground'
                                  : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                            }`}
                          >
                            <span>{session.startTime}</span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                                active
                                  ? full
                                    ? 'bg-destructive text-white'
                                    : 'bg-brand text-brand-foreground'
                                  : full
                                    ? 'bg-destructive/15 text-destructive'
                                    : 'bg-secondary text-muted-foreground'
                              }`}
                            >
                              {full ? 'Full' : `${session.remainingSeats} left`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {sessionStartTimes.map((sessionTime) => {
                        const active = sessionTime === selectedTime;
                        return (
                          <button
                            key={sessionTime}
                            type="button"
                            disabled={submitting}
                            onClick={() => setSelectedTime(sessionTime)}
                            aria-pressed={active}
                            className={`rounded-full border px-4 py-2 text-[13px] font-bold transition active:scale-95 ${
                              active
                                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                                : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
                            }`}
                          >
                            {sessionTime}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div>
                <div className="flex items-baseline justify-between">
                  <p className="text-[13px] font-bold text-foreground">
                    Participants
                  </p>
                  <span className="text-[12px] font-medium text-muted-foreground">
                    {useSupabaseRpc
                      ? sessionHasNoCapacity
                        ? 'Session is full'
                        : `${totalGuests} / ${maxGuests} left`
                      : `${totalGuests} / ${maxGuests} max`}
                  </span>
                </div>

                <div className="mt-2 space-y-3 rounded-3xl border border-border bg-secondary/50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[14px] font-bold text-foreground">
                        Adult (18+)
                      </p>
                      <p className="text-[12px] text-muted-foreground">
                        {formatPrice(listing.price)} each
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setAdults((a) => (a > 0 && a + youth > 1 ? a - 1 : a))
                        }
                        disabled={submitting || adults <= 0 || totalGuests <= 1}
                        aria-label="Decrease adults"
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
                      >
                        <Minus size={14} />
                      </button>
                      <span
                        className="min-w-[1.5rem] text-center text-[15px] font-bold tabular-nums text-foreground"
                        aria-live="polite"
                      >
                        {adults}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAdults((a) =>
                            totalGuests < maxGuests ? a + 1 : a,
                          )
                        }
                        disabled={submitting || totalGuests >= maxGuests}
                        aria-label="Increase adults"
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>

                  {listing.youthAllowed && (
                    <div className="flex items-center justify-between gap-3 border-t border-border/70 pt-3">
                      <div>
                        <p className="text-[14px] font-bold text-foreground">
                          Youth (8–17)
                        </p>
                        <p className="text-[12px] text-muted-foreground">
                          {formatPrice(listing.youthPrice)} each
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setYouth((y) =>
                              y > 0 && adults + y > 1 ? y - 1 : y,
                            )
                          }
                          disabled={
                            submitting || youth <= 0 || totalGuests <= 1
                          }
                          aria-label="Decrease youth"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
                        >
                          <Minus size={14} />
                        </button>
                        <span
                          className="min-w-[1.5rem] text-center text-[15px] font-bold tabular-nums text-foreground"
                          aria-live="polite"
                        >
                          {youth}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setYouth((y) =>
                              totalGuests < maxGuests ? y + 1 : y,
                            )
                          }
                          disabled={submitting || totalGuests >= maxGuests}
                          aria-label="Increase youth"
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-background text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-35"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-border/70 pt-3">
                    <span className="text-[13px] font-semibold text-muted-foreground">
                      Estimated total
                    </span>
                    <span className="text-[17px] font-bold tabular-nums text-foreground">
                      {formatPrice(liveTotal)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="walkin-guest-note"
                  className="block text-[13px] font-bold text-foreground"
                >
                  Notes{' '}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </label>
                <textarea
                  id="walkin-guest-note"
                  rows={2}
                  disabled={submitting}
                  value={guestNote}
                  onChange={(e) => setGuestNote(e.target.value)}
                  placeholder="Paid cash at door · vegetarian"
                  className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-white px-4 py-2.5 text-[14px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground"
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2
                    size={18}
                    className={
                      checkInNow
                        ? 'text-brand-foreground'
                        : 'text-muted-foreground'
                    }
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-[14px] font-bold text-foreground">
                      Check in immediately
                    </p>
                    <p className="text-[12px] text-muted-foreground">
                      Mark guest as Checked In upon adding
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  disabled={submitting}
                  aria-checked={checkInNow}
                  aria-label="Check in immediately"
                  onClick={() => setCheckInNow((v) => !v)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                    checkInNow ? 'bg-brand' : 'bg-border'
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition-transform ${
                      checkInNow ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="shrink-0 border-t border-border bg-background/95 px-5 py-3.5 backdrop-blur-md">
              <button
                type="submit"
                disabled={
                  submitting ||
                  sessionHasNoCapacity ||
                  (useSupabaseRpc && !selectedLiveSession)
                }
                className="gs-btn w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin" />
                    ADDING WALK-IN GUEST…
                  </span>
                ) : sessionHasNoCapacity ? (
                  'SESSION FULL'
                ) : (
                  'ADD WALK-IN GUEST'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
