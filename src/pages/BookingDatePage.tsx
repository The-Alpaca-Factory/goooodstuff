import { computeBookingTotal, maxSeats } from '../utils/bookingTotal';
import {
  areOptionQuantitiesEqual,
  buildInitialOptionQuantities,
  clampOptionQuantities,
  encodeSelectedOptionsParam,
  optionQuantitiesToInputs,
  resolveSelectedBookingOptions,
  type OptionQuantities,
} from '../utils/bookingOptions';
import { splitPeople } from '../utils/partySplit';
import { useEffect, useMemo, useState } from 'react';
import { LoadingScreen } from '../components/LoadingScreen';
import { track } from '../services/analytics';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuthSession } from '../store/auth';
import { ListingReadFailed } from '../components/listing/ListingReadFailed';
import { useLiveListing } from '../components/booking/useLiveListing';
import { BookingCalendar } from '../components/booking/BookingCalendar';
import {
  CheckoutListingNotFound,
  CheckoutOwnListing,
} from '../components/booking/CheckoutListingStates';
import { useOwnDbStudio } from '../store/useMyStudio';
import { DateFooter } from '../components/booking/DateFooter';
import { DateGuestsSection } from '../components/booking/DateGuestsSection';
import { SessionGoneNotice } from '../components/booking/SessionGoneNotice';
import { SessionTimePicker } from '../components/booking/SessionTimePicker';
import { SignInNotice } from '../components/booking/SignInNotice';
import type { Session } from '../../shared/types';
import { requiresUserSignIn } from '../utils/authStatus';
import { beginSignIn, readCheckout } from '../checkout/checkout';
import {
  createListingNavState,
  getListingOrigin,
  getOriginTarget,
  withOriginParam,
} from '../../shared/utils/navigation';
import {
  hasUpcomingDates,
  isSessionOpen,
  pickInitialSession,
} from '../utils/bookingSessionSelection';
import { useBookingTranslation } from '../i18n/useBookingTranslation';
import { usePageTitle } from '../hooks/usePageTitle';

export default function BookingDatePage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const origin = getListingOrigin(location.state, location.search);
  const { authLoading, user } = useAuthSession();
  const ownStudio = useOwnDbStudio();
  const { t } = useBookingTranslation();

  const {
    liveListing: listing,
    fetchingListing,
    readFailed,
    refreshListing,
  } = useLiveListing(slug, { sessionId: searchParams.get('sessionId') });
  const sessions = useMemo(
    () => (listing?.sessions ?? []).filter((s) => s.status !== 'cancelled'),
    [listing],
  );
  const hasLiveSessions = sessions.length > 0;

  const availableDateKeys = useMemo(() => {
    if (!listing) return [];
    if (hasLiveSessions) {
      return Array.from(new Set(sessions.map((s) => s.dateIso))).sort();
    }
    return Object.keys(listing.slots)
      .filter((d) => listing.slots[d]?.length > 0)
      .sort();
  }, [listing, hasLiveSessions, sessions]);

  const { session: initialSession, requestedGone } = useMemo(
    () => pickInitialSession(sessions, searchParams),
    [sessions, searchParams],
  );

  const initialDate = useMemo(() => {
    if (!listing || requestedGone) return '';
    if (initialSession) return initialSession.dateIso;

    const paramDate = searchParams.get('date');
    if (paramDate && listing.slots[paramDate]?.length) {
      return paramDate;
    }
    if (listing.slots[listing.defaultDate]?.length) {
      return listing.defaultDate;
    }
    return availableDateKeys[0] ?? '';
  }, [listing, initialSession, requestedGone, searchParams, availableDateKeys]);

  const initialTime = useMemo(() => {
    if (!listing || !initialDate) return '';
    if (initialSession) return initialSession.startTime;

    const sessionTimesForDate = listing.slots[initialDate] ?? [];
    const paramTime = searchParams.get('time');
    if (paramTime && sessionTimesForDate.includes(paramTime)) {
      return paramTime;
    }
    if (
      initialDate === listing.defaultDate &&
      sessionTimesForDate.includes(listing.defaultTime)
    ) {
      return listing.defaultTime;
    }
    return sessionTimesForDate[0] ?? '';
  }, [listing, initialDate, initialSession, searchParams]);

  const initialYouth = useMemo(() => {
    if (!listing || !listing.youthAllowed) return 0;
    const raw = Number.parseInt(
      searchParams.get('youth') ?? searchParams.get('youths') ?? '0',
      10,
    );
    if (Number.isNaN(raw)) return 0;
    return Math.max(0, Math.min(maxSeats(initialSession, listing), raw));
  }, [listing, searchParams, initialSession]);

  const initialAdults = useMemo(() => {
    if (!listing) return 1;
    const rawParam = searchParams.get('adults');
    if (rawParam === null) return 1;
    const raw = Number.parseInt(rawParam, 10);
    if (Number.isNaN(raw)) return 1;
    return Math.max(0, Math.min(maxSeats(initialSession, listing), raw));
  }, [listing, searchParams, initialSession]);

  const initialPeople = useMemo(() => {
    if (!listing) return 1;
    const combined = initialAdults + initialYouth;
    const maxCap =
      initialSession && isSessionOpen(initialSession)
        ? maxSeats(initialSession, listing)
        : maxSeats(null, listing);
    if (combined <= 0) return 1;
    return Math.max(1, Math.min(Math.max(1, maxCap), combined));
  }, [listing, initialAdults, initialYouth, initialSession]);

  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [selectedTime, setSelectedTime] = useState(initialTime);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(
    initialSession?.id ?? '',
  );
  const [people, setPeople] = useState(initialPeople);
  const pricingOptions = useMemo(
    () => listing?.pricingOptions ?? [],
    [listing?.pricingOptions],
  );
  const hasPricingOptions = pricingOptions.length > 0;
  const rawOptionsParam = searchParams.get('options');
  const initialMaxCap = useMemo(() => {
    if (!listing) return 1;
    if (initialSession) {
      return isSessionOpen(initialSession)
        ? Math.max(1, maxSeats(initialSession))
        : 0;
    }
    return maxSeats(null, listing);
  }, [listing, initialSession]);

  const [optionQuantities, setOptionQuantities] = useState<OptionQuantities>(
    () =>
      buildInitialOptionQuantities(
        pricingOptions,
        initialMaxCap,
        rawOptionsParam,
      ),
  );

  useEffect(() => {
    setSelectedDate(initialDate);
    setSelectedTime(initialTime);
    setSelectedSessionId(initialSession?.id ?? '');
    setPeople(initialPeople);
    setOptionQuantities(
      buildInitialOptionQuantities(
        pricingOptions,
        initialMaxCap,
        rawOptionsParam,
      ),
    );
  }, [
    initialDate,
    initialTime,
    initialSession?.id,
    initialPeople,
    pricingOptions,
    initialMaxCap,
    rawOptionsParam,
  ]);

  const sessionsForDate = useMemo(
    () =>
      hasLiveSessions ? sessions.filter((s) => s.dateIso === selectedDate) : [],
    [hasLiveSessions, sessions, selectedDate],
  );

  const selectedSession = useMemo<Session | null>(() => {
    if (!hasLiveSessions) return null;
    if (selectedSessionId) {
      const byId = sessions.find((s) => s.id === selectedSessionId);
      if (byId) return byId;
    }
    if (requestedGone) return null;
    return (
      sessionsForDate.find(
        (s) => s.startTime === selectedTime && isSessionOpen(s),
      ) ??
      sessionsForDate.find(isSessionOpen) ??
      sessionsForDate[0] ??
      null
    );
  }, [
    hasLiveSessions,
    sessions,
    selectedSessionId,
    sessionsForDate,
    selectedTime,
    requestedGone,
  ]);
  // Until the Guest taps a Session, the step has none
  const sessionGone = requestedGone && !selectedSession;

  const maxSelectableSeats = useMemo(() => {
    if (!listing) return 1;
    if (selectedSession) {
      if (!isSessionOpen(selectedSession)) return 0;
      return Math.max(1, maxSeats(selectedSession));
    }
    return maxSeats(null, listing);
  }, [listing, selectedSession]);

  useEffect(() => {
    if (maxSelectableSeats >= 1 && people > maxSelectableSeats) {
      setPeople(maxSelectableSeats);
    }
  }, [maxSelectableSeats, people]);

  useEffect(() => {
    if (!hasPricingOptions) return;
    setOptionQuantities((prev) => {
      const clamped = clampOptionQuantities(
        prev,
        pricingOptions,
        maxSelectableSeats,
      );
      return areOptionQuantitiesEqual(prev, clamped, pricingOptions)
        ? prev
        : clamped;
    });
  }, [hasPricingOptions, pricingOptions, maxSelectableSeats]);

  usePageTitle(
    readFailed || (fetchingListing && !listing)
      ? null
      : t(!listing ? 'listingMissing.title' : 'date.title'),
  );

  if (fetchingListing && !listing) {
    return <LoadingScreen message={t('loading.sessions')} />;
  }

  if (readFailed) {
    return <ListingReadFailed onRetry={refreshListing} />;
  }

  if (!listing) {
    return (
      <CheckoutListingNotFound>
        <p className="mt-2 text-sm text-muted-foreground">
          {t('listingMissing.schedule')}
        </p>
      </CheckoutListingNotFound>
    );
  }

  if (ownStudio && ownStudio.id === listing.studioId) {
    return <CheckoutOwnListing slug={listing.slug} />;
  }

  if (!hasUpcomingDates(listing)) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-background px-8 text-center">
        {requestedGone && <SessionGoneNotice className="mb-6" />}
        <h1 className="gs-title text-3xl text-foreground">
          {t('date.noDatesTitle')}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t('date.noDatesBody')}
        </p>
        <Link
          to={`/listings/${listing.slug}`}
          replace
          state={createListingNavState(origin)}
          className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
        >
          {t('date.backToListing')}
        </Link>
      </div>
    );
  }

  const sessionStartTimes = listing.slots[selectedDate] ?? [];
  const requiresSignIn = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });
  const currentUrl = `${location.pathname}${location.search}`;
  const signIn = beginSignIn(withOriginParam(currentUrl, origin));

  const handleSelectDate = (isoDate: string) => {
    setSelectedDate(isoDate);
    if (sessionGone) return;
    if (hasLiveSessions) {
      const nextSessions = sessions.filter((s) => s.dateIso === isoDate);
      const preferred =
        nextSessions.find(isSessionOpen) ?? nextSessions[0] ?? null;
      setSelectedSessionId(preferred?.id ?? '');
      setSelectedTime(preferred?.startTime ?? '');
      return;
    }

    const nextSessionTimes = listing.slots[isoDate] ?? [];
    if (!nextSessionTimes.includes(selectedTime)) {
      setSelectedTime(nextSessionTimes[0] ?? '');
    }
  };

  const handleSelectSession = (session: Session) => {
    if (!isSessionOpen(session)) return;
    setSelectedSessionId(session.id);
    setSelectedDate(session.dateIso);
    setSelectedTime(session.startTime);
  };

  const hasBookableSelection = hasLiveSessions
    ? Boolean(selectedSession && isSessionOpen(selectedSession))
    : Boolean(selectedDate && selectedTime);
  const party = splitPeople(people, initialAdults, initialYouth);
  const selectedOptionInputs = hasPricingOptions
    ? optionQuantitiesToInputs(optionQuantities, pricingOptions)
    : undefined;
  const resolvedSelectedOptions = hasPricingOptions
    ? resolveSelectedBookingOptions(optionQuantities, pricingOptions)
    : undefined;
  const bookingTotal = computeBookingTotal({
    listing,
    session: selectedSession,
    adults: party.adults,
    youths: party.youths,
    selectedOptions: selectedOptionInputs,
  });
  const totalSeats = hasPricingOptions ? bookingTotal.seats : people;
  const { total } = bookingTotal;
  const canContinue =
    hasBookableSelection && totalSeats >= 1 && totalSeats <= maxSelectableSeats;

  const handleChangeOptionQuantity = (
    optionId: string,
    nextQuantity: number,
  ) => {
    setOptionQuantities((prev) => {
      const candidate = {
        ...prev,
        [optionId]: Math.max(0, Math.floor(nextQuantity)),
      };
      return clampOptionQuantities(
        candidate,
        pricingOptions,
        maxSelectableSeats,
      );
    });
  };

  // A Studio Schedule opened this step, so Back returns there; else to the Listing page
  const handleBack = () => {
    const target = origin.startsWith('/studios/')
      ? getOriginTarget(origin)
      : {
          to: `/listings/${listing.slug}`,
          state: createListingNavState(origin),
        };
    navigate(target.to, { replace: true, state: target.state });
  };

  const handleContinue = () => {
    const nextAdults = hasPricingOptions ? totalSeats : party.adults;
    const preservedYouth = hasPricingOptions ? 0 : party.youths;
    const qs = new URLSearchParams({
      date: selectedSession?.dateIso ?? selectedDate,
      time: selectedSession?.startTime ?? selectedTime,
      adults: String(nextAdults),
      youth: String(preservedYouth),
    });
    if (selectedSession) {
      qs.set('sessionId', selectedSession.id);
    }
    const encodedOptions = hasPricingOptions
      ? encodeSelectedOptionsParam(optionQuantities, pricingOptions)
      : null;
    if (encodedOptions) {
      qs.set('options', encodedOptions);
    }

    if (requiresSignIn) {
      const targetBookUrl = withOriginParam(
        `/listings/${listing.slug}/book?${qs.toString()}`,
        origin,
      );
      const bookSignIn = beginSignIn(targetBookUrl);
      navigate(bookSignIn.to, { state: bookSignIn.state });
      return;
    }
    if (!canContinue) return;

    track('slot_chosen', { listing_slug: listing.slug });
    navigate(`/listings/${listing.slug}/review?${qs.toString()}`, {
      state: createListingNavState(origin, readCheckout(location)),
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center gap-3.5 px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={handleBack}
          aria-label={
            origin.startsWith('/studios/')
              ? t('date.backToSchedule')
              : t('date.back')
          }
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="gs-title text-[26px] leading-none text-foreground">
            {t('date.title')}
          </h1>
          <p className="mt-1 truncate text-[13px] font-medium text-muted-foreground">
            {listing.title}
          </p>
        </div>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-8 pt-3">
        {sessionGone && <SessionGoneNotice />}

        {requiresSignIn && (
          <SignInNotice
            title={t('date.signInTitle')}
            description={t('date.signInBody')}
          >
            <Link
              to={signIn.to}
              state={signIn.state}
              className="mt-2 inline-flex text-[12.5px] font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4"
            >
              {t('date.signInNow')}
            </Link>
          </SignInNotice>
        )}

        <BookingCalendar
          sessionTimes={listing.slots}
          sessions={hasLiveSessions ? sessions : undefined}
          selectedDate={selectedDate}
          onSelectDate={handleSelectDate}
        />

        {(selectedDate || !sessionGone) && (
          <SessionTimePicker
            selectedDate={selectedDate}
            hasLiveSessions={hasLiveSessions}
            sessionsForDate={sessionsForDate}
            selectedSession={selectedSession}
            onSelectSession={handleSelectSession}
            sessionStartTimes={sessionStartTimes}
            selectedTime={selectedTime}
            onSelectTime={setSelectedTime}
          />
        )}

        <DateGuestsSection
          listing={listing}
          selectedSession={selectedSession}
          people={people}
          maxSelectableSeats={maxSelectableSeats}
          optionQuantities={optionQuantities}
          onChangeOptionQuantity={handleChangeOptionQuantity}
          onDecrease={() => setPeople((p) => Math.max(1, p - 1))}
          onIncrease={() =>
            setPeople((p) => Math.min(maxSelectableSeats, p + 1))
          }
        />
      </div>

      <DateFooter
        total={total}
        selectedDate={selectedDate}
        selectedTime={selectedTime}
        adults={hasPricingOptions ? totalSeats : party.adults}
        youths={hasPricingOptions ? 0 : party.youths}
        selectedOptions={resolvedSelectedOptions}
        requiresSignIn={requiresSignIn && !sessionGone}
        canContinue={canContinue}
        onContinue={handleContinue}
      />
    </div>
  );
}
