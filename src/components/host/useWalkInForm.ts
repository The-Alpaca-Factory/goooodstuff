import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useForm, useSelector } from '@tanstack/react-form';
import { track } from '../../services/analytics';
import { useRefreshSeats } from './useRefreshSeats';
import { useAppStore } from '../../store/appStore';
import type { Booking, Listing, Session } from '../../types';
import { clearSubmitErrors, toFormErrors } from '../../utils/tanstackForm';
import {
  WALK_IN_NAME_ERROR,
  WALK_IN_NO_SESSION_ERROR,
  buildWalkInValues,
  getAvailableDates,
  getInitialDate,
  getLiveSessions,
  getWalkInSeatError,
  guestsAfterDateChange,
  guestsAfterSessionChange,
  pickSessionOnDate,
  resolveSelectedSession,
  type WalkInFormValues,
} from '../../utils/walkIn';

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

export type WalkInFormApi = ReturnType<typeof useWalkInForm>['form'];

export function useWalkInForm({
  open,
  listing,
  defaultDate,
  onClose,
  onAdded,
}: UseWalkInFormOptions) {
  const { bookingActions, showToast } = useAppStore();
  const refreshSeats = useRefreshSeats(listing.slug);

  const liveSessions = useMemo<Session[]>(
    () => getLiveSessions(listing.sessions),
    [listing.sessions],
  );

  const availableDates = useMemo(
    () => getAvailableDates(liveSessions),
    [liveSessions],
  );

  const initialDate = useMemo(
    () =>
      getInitialDate({
        defaultDate,
        availableDates,
        liveSessions,
        listingDefaultDate: listing.defaultDate,
      }),
    [defaultDate, availableDates, liveSessions, listing.defaultDate],
  );

  const [sessionError, setSessionError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const openedRef = useRef(false);
  const hadSessionsRef = useRef(false);
  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState<WalkInFormValues>(() =>
    buildWalkInValues(liveSessions, initialDate),
  );

  const form = useForm({
    defaultValues,
    listeners: {
      onChange: () => setServerError(null),
    },
    validators: {
      onSubmit: ({ value }) =>
        toFormErrors({
          guestName: value.guestName.trim() ? undefined : WALK_IN_NAME_ERROR,
        }),
    },
    onSubmit: async ({ value }) => {
      const session = resolveSelectedSession(
        liveSessions,
        value.selectedDate,
        value.selectedSessionId,
      );
      if (!session) {
        setSessionError(WALK_IN_NO_SESSION_ERROR);
        return;
      }
      const totalGuests = value.adults + value.youth;
      const seatError = getWalkInSeatError(session, totalGuests);
      if (seatError) {
        setSessionError(seatError);
        return;
      }

      const guestName = value.guestName.trim();
      const { booking, error } = await bookingActions.addWalkIn({
        sessionId: session.id,
        guestName,
        guestContact: value.guestContact.trim(),
        adults: value.adults,
        youths: listing.youthAllowed ? value.youth : 0,
        guestNote: value.guestNote.trim() || null,
        checkInNow: value.checkInNow,
      });

      if (error || !booking) {
        setServerError(
          error || 'Unable to add walk-in guest. Please try again.',
        );
        return;
      }

      if (value.checkInNow) track('guest_checked_in');
      refreshSeats();
      showToast(
        value.checkInNow
          ? `Added & checked in ${guestName}`
          : `Added Walk-in Guest ${guestName}`,
      );
      onAdded?.({ date: session.dateIso, checkedIn: value.checkInNow });
      onClose();
    },
  });

  const submitting = useSelector(form.store, (state) => state.isSubmitting);
  const selectedDate = useSelector(
    form.store,
    (state) => state.values.selectedDate,
  );
  const selectedSessionId = useSelector(
    form.store,
    (state) => state.values.selectedSessionId,
  );
  const adults = useSelector(form.store, (state) => state.values.adults);
  const youth = useSelector(form.store, (state) => state.values.youth);

  useEffect(() => {
    if (!open) {
      openedRef.current = false;
      return;
    }
    const start = buildWalkInValues(liveSessions, initialDate);
    if (!openedRef.current) {
      openedRef.current = true;
      hadSessionsRef.current = liveSessions.length > 0;
      form.reset(start, { keepDefaultValues: true });
      setSessionError(null);
      setServerError(null);
      return;
    }
    // Opened before the Sessions loaded: choose the default one now, but keep the typed text
    if (!hadSessionsRef.current) {
      hadSessionsRef.current = liveSessions.length > 0;
      form.setFieldValue('selectedDate', start.selectedDate);
      form.setFieldValue('selectedSessionId', start.selectedSessionId);
      setSessionError(null);
      return;
    }
    hadSessionsRef.current = liveSessions.length > 0;
    const { selectedDate: date, selectedSessionId: id } = form.state.values;
    if (resolveSelectedSession(liveSessions, date, id)) {
      setSessionError(null);
      return;
    }
    form.setFieldValue('selectedSessionId', '');
    // With no Session left, the picker's empty message is enough
    setSessionError(liveSessions.length > 0 ? WALK_IN_NO_SESSION_ERROR : null);
  }, [open, initialDate, liveSessions, form]);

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

  const selectedLiveSession = resolveSelectedSession(
    liveSessions,
    selectedDate,
    selectedSessionId,
  );

  const maxGuests = Math.max(0, selectedLiveSession?.remainingSeats ?? 0);

  const totalGuests = adults + youth;
  const liveTotal =
    adults * listing.price +
    (listing.youthAllowed ? youth * listing.youthPrice : 0);

  const clearServerError = () => setServerError(null);

  const handleSelectDate = (dateIso: string) => {
    setSessionError(null);
    setServerError(null);
    const preferred = pickSessionOnDate(liveSessions, dateIso);
    const next = guestsAfterDateChange({ adults, youth }, preferred);
    form.setFieldValue('selectedDate', dateIso);
    form.setFieldValue('selectedSessionId', preferred?.id ?? '');
    form.setFieldValue('adults', next.adults);
    form.setFieldValue('youth', next.youth);
  };

  const handleSelectLiveSession = (session: Session) => {
    setSessionError(null);
    setServerError(null);
    const next = guestsAfterSessionChange({ adults, youth }, session);
    form.setFieldValue('selectedSessionId', session.id);
    form.setFieldValue('adults', next.adults);
    form.setFieldValue('youth', next.youth);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSessionError(null);
    setServerError(null);
    clearSubmitErrors(form);
    await form.handleSubmit();
  };

  return {
    form,
    availableDates,
    selectedDate,
    selectedLiveSession,
    sessionsForSelectedDate,
    adults,
    youth,
    sessionError,
    serverError,
    submitting,
    maxGuests,
    totalGuests,
    liveTotal,
    clearServerError,
    handleSelectDate,
    handleSelectLiveSession,
    handleSubmit,
  };
}
