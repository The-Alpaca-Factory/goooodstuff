import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { track } from '../../services/analytics';
import { useAppStore } from '../../store/appStore';
import type { Booking, Listing, Session } from '../../types';

export interface UseWalkInFormOptions {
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

export function useWalkInForm({
  open,
  listing,
  defaultDate,
  onClose,
  onAdded,
}: UseWalkInFormOptions) {
  const { bookingActions, showToast } = useAppStore();

  const liveSessions = useMemo<Session[]>(() => {
    return (listing.sessions ?? [])
      .filter((s) => s.status !== 'cancelled')
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }, [listing.sessions]);

  const availableDates = useMemo(() => {
    const dateSet = new Set<string>(liveSessions.map((s) => s.dateIso));
    return Array.from(dateSet).sort();
  }, [liveSessions]);

  const initialDate = useMemo(() => {
    if (defaultDate && availableDates.includes(defaultDate)) {
      return defaultDate;
    }
    const firstOpen = liveSessions.find((s) => s.remainingSeats > 0);
    if (firstOpen) return firstOpen.dateIso;
    return availableDates[0] ?? listing.defaultDate;
  }, [defaultDate, availableDates, liveSessions, listing.defaultDate]);

  const [guestName, setGuestName] = useState('');
  const [guestContact, setGuestContact] = useState('');
  const [selectedDate, setSelectedDate] = useState(initialDate);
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

    const sessionsOnDate = liveSessions.filter((s) => s.dateIso === nextDate);
    const preferred =
      sessionsOnDate.find((s) => s.remainingSeats > 0) ?? sessionsOnDate[0];
    setSelectedSessionId(preferred?.id ?? '');
  }, [open, initialDate, liveSessions]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  const sessionsForSelectedDate = liveSessions.filter(
    (s) => s.dateIso === selectedDate,
  );

  const selectedLiveSession =
    sessionsForSelectedDate.find((s) => s.id === selectedSessionId) ??
    sessionsForSelectedDate[0] ??
    null;

  const maxGuests = Math.max(0, selectedLiveSession?.remainingSeats ?? 0);

  const totalGuests = adults + youth;
  const liveTotal =
    adults * listing.price +
    (listing.youthAllowed ? youth * listing.youthPrice : 0);

  const handleSelectDate = (dateIso: string) => {
    setSelectedDate(dateIso);
    setSubmitError(null);

    const matching = liveSessions.filter((s) => s.dateIso === dateIso);
    const preferred = matching.find((s) => s.remainingSeats > 0) ?? matching[0];
    setSelectedSessionId(preferred?.id ?? '');
    if (preferred && adults + youth > preferred.remainingSeats) {
      const cap = Math.max(1, preferred.remainingSeats);
      setAdults(Math.min(adults, cap));
      setYouth(0);
    }
  };

  const handleSelectLiveSession = (session: Session) => {
    setSelectedSessionId(session.id);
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
    const { booking, error } = await bookingActions.addWalkIn({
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
      setSubmitError(error || 'Unable to add walk-in guest. Please try again.');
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
  };

  return {
    availableDates,
    selectedDate,
    selectedLiveSession,
    sessionsForSelectedDate,
    guestName,
    setGuestName,
    guestContact,
    setGuestContact,
    adults,
    setAdults,
    youth,
    setYouth,
    guestNote,
    setGuestNote,
    checkInNow,
    setCheckInNow,
    nameError,
    setNameError,
    submitError,
    submitting,
    maxGuests,
    totalGuests,
    liveTotal,
    handleSelectDate,
    handleSelectLiveSession,
    handleSubmit,
  };
}
