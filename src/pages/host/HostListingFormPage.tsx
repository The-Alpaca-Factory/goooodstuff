import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-form';
import { useFreshRead } from '../../hooks/useFreshRead';
import { LoadingScreen } from '../../components/LoadingScreen';
import { track } from '../../services/analytics';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { useOwnDbStudio } from '../../store/useMyStudio';
import {
  hostListingQuery,
  hostStudioQuery,
  storeSavedListing,
  type HostListingData,
  type HostStudioData,
} from '../../lib/hostQueries';
import { queryKeys } from '../../lib/queryKeys';
import { partialOf } from '../../lib/queryResult';
import { invalidateListingCache } from '../../services/listingPrefetch';
import {
  createListingWithSessions,
  updateListingWithSessions,
} from '../../services/hostListingsService';
import { ListingBasicsSection } from '../../components/host/ListingBasicsSection';
import { ListingFormFooter } from '../../components/host/ListingFormFooter';
import { ListingFormHeader } from '../../components/host/ListingFormHeader';
import { ListingGuestInfoSection } from '../../components/host/ListingGuestInfoSection';
import { ListingLocationSection } from '../../components/host/ListingLocationSection';
import { ListingPhotosSection } from '../../components/host/ListingPhotosSection';
import { ListingVideoSection } from '../../components/host/ListingVideoSection';
import { ListingPricingSection } from '../../components/host/ListingPricingSection';
import { ListingPromptPaySection } from '../../components/host/ListingPromptPaySection';
import { ListingScheduleSection } from '../../components/host/ListingScheduleSection';
import { useListingForm } from '../../components/host/useListingForm';
import {
  buildListingSubmissionFields,
  canPublishListing,
  derivePriceInfo,
  getBookedCountsBySessionTime,
  getFirstErrorSection,
  getMaxBookedSeats,
  isPaidPublishBlocked,
  resolveListingFormDefaults,
  validateListingForm,
  type FormErrors,
  type ListingFormFields,
} from '../../utils/listingForm';
import type {
  ListingStatus,
  StudioVerificationStatus,
  UserProfile,
} from '../../types';

// One form per User: typed text, errors and the loaded Listing never carry over to the next User
export default function HostListingFormPage() {
  const { user } = useAuthSession();
  return <ListingFormScreen key={user?.id ?? 'signed-out'} />;
}

function ListingFormScreen() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const justOnboarded = Boolean(
    (useLocation().state as { justOnboarded?: boolean } | null)?.justOnboarded,
  );
  const goToStudio = () =>
    navigate('/host', justOnboarded ? { state: { justOnboarded: true } } : {});
  const { profile, refreshPublicListings, showToast } = useAppStore();
  const { user, authLoading } = useAuthSession();
  const dbStudio = useOwnDbStudio();

  const isEditMode = Boolean(slug);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showKnowDetails, setShowKnowDetails] = useState(isEditMode);

  const queryClient = useQueryClient();
  const userId = user?.id ?? '';
  const readEnabled = !authLoading && Boolean(user);

  const listingQuery = useQuery({
    ...hostListingQuery(userId, slug ?? ''),
    enabled: readEnabled && isEditMode,
  });
  const studioQuery = useQuery({
    ...hostStudioQuery(userId),
    enabled: readEnabled && !isEditMode,
  });
  const activeQuery = isEditMode ? listingQuery : studioQuery;
  const activeKey = isEditMode
    ? queryKeys.hostListing(userId, slug ?? '')
    : queryKeys.hostStudio(userId);

  // A form fills only from a read that really ran after it opened, never from the cache
  const read = useFreshRead(activeKey, readEnabled);
  // A read that runs without data (after a failed one) is loading, never "not found"
  const readingWithoutData = activeQuery.isFetching && !activeQuery.data;
  const loadingInitial =
    authLoading || (Boolean(user) && (read === null || readingWithoutData));

  // Once filled, a failed refresh keeps the form; before that, a failed read means no Listing, as before
  const [filledSlug, setFilledSlug] = useState<string | null>(null);
  const filled = filledSlug === (slug ?? null);
  if (isEditMode && read === 'success' && !filled) {
    setFilledSlug(slug ?? null);
  }
  const listingData: HostListingData | undefined =
    filled || read === 'success' ? listingQuery.data : undefined;
  const existingListing = isEditMode
    ? (listingData?.listing ?? undefined)
    : undefined;

  // The latest read decides, as before: a Studio that came back with an error still counts, and a failed read falls back to the auth provider's copy
  const queriedStudio = activeQuery.isError
    ? partialOf<HostListingData | HostStudioData>(activeQuery.error)?.studio
    : isEditMode
      ? listingQuery.data?.studio
      : studioQuery.data?.studio;
  // Undefined until the first read has finished: the form fills its Studio fields only from that read
  const formStudio = read === null ? undefined : (queriedStudio ?? dbStudio);
  const activeStudio = formStudio ?? dbStudio;
  const studioVerificationStatus: StudioVerificationStatus =
    activeStudio?.verification_status ?? 'unverified';

  // The saved profile can still be the earlier User's until this User's account has loaded
  const ownProfile: UserProfile =
    user && profile.id === user.id
      ? profile
      : {
          ...profile,
          name: '',
          studioName: undefined,
          hostBio: undefined,
          savedAreas: [],
          interests: [],
          customCategories: [],
        };
  const defaults = resolveListingFormDefaults(ownProfile, activeStudio);
  const { defaultStudioName } = defaults;

  // Section refs for smooth scroll to first validation error
  const photosRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLElement>(null);
  const basicsRef = useRef<HTMLElement>(null);
  const locationRef = useRef<HTMLElement>(null);
  const pricingRef = useRef<HTMLElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const promptPayRef = useRef<HTMLElement>(null);
  const customCategoryInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusCustomCategoryRef = useRef(false);

  const scrollToFirstError = (nextErrors: FormErrors) => {
    const section = getFirstErrorSection(nextErrors);
    const refs = {
      photos: photosRef,
      video: videoRef,
      basics: basicsRef,
      location: locationRef,
      pricing: pricingRef,
      schedule: scheduleRef,
      promptPay: promptPayRef,
    };
    if (!section) return;
    refs[section].current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
    if (
      section === 'basics' &&
      !nextErrors.title &&
      nextErrors.customCategory
    ) {
      customCategoryInputRef.current?.focus();
    }
  };

  const persistListing = async (
    values: ListingFormFields,
    targetStatus: ListingStatus,
  ) => {
    const { parsedPrice } = derivePriceInfo(values.priceStr);
    const {
      cleanNeighborhood,
      cleanCustomCategoryLabel,
      roundedPrice,
      cleanAbout,
      resolvedTagline,
      resolvedYouthNote,
    } = buildListingSubmissionFields({
      neighborhoodText: values.isOtherNeighborhood
        ? values.customNeighborhood
        : values.neighborhood,
      category: values.category,
      customCategoryLabel: values.customCategoryLabel,
      tagline: values.tagline,
      hostName: values.hostName,
      defaultStudioName,
      title: values.title,
      parsedPrice,
      youthAllowed: values.youthAllowed,
      steps: values.steps,
      included: values.included,
      takeHome: values.takeHome,
      goodToKnow: values.goodToKnow,
    });
    const dbInput = {
      title: values.title.trim(),
      tagline: resolvedTagline,
      category: values.category,
      customCategoryLabel: cleanCustomCategoryLabel,
      neighborhood: cleanNeighborhood,
      meetingPoint: values.meetingPoint.trim(),
      meetingNote: values.meetingNote.trim() || undefined,
      level: values.level,
      price: roundedPrice,
      youthAllowed: values.youthAllowed,
      youthPrice: values.youthAllowed
        ? Math.round(roundedPrice / 2)
        : roundedPrice,
      youthNote: resolvedYouthNote,
      durationHours: values.durationHours,
      maxGroupSize: values.maxGroupSize,
      cancellationPolicy: values.cancellationPolicy,
      images: values.images,
      video: values.videoUrl.trim() ? values.video : null,
      about: cleanAbout,
      promptPayQr: values.promptPayQr?.qrImageUrl ? values.promptPayQr : null,
      status: targetStatus,
      slots: values.sessionTimes,
    };

    const result =
      isEditMode && existingListing?.id
        ? await updateListingWithSessions(existingListing.id, dbInput)
        : await createListingWithSessions(dbInput);

    if (result.error || !result.listing) {
      if (result.listingSaved && existingListing?.slug) {
        invalidateListingCache(existingListing.slug);
        void refreshPublicListings();
      }
      setSubmitError(
        result.error || 'Unable to save workshop. Please try again.',
      );
      return;
    }

    if (!isEditMode) track('listing_created');
    if (user) {
      await storeSavedListing(
        queryClient,
        user.id,
        result.listing,
        existingListing?.slug,
      );
    }
    if (existingListing?.slug) invalidateListingCache(existingListing.slug);
    if (result.listing.slug) invalidateListingCache(result.listing.slug);
    await refreshPublicListings();
    showToast(
      targetStatus === 'published'
        ? isEditMode
          ? 'Workshop changes published'
          : 'Workshop published to Discover'
        : 'Workshop saved as draft',
    );
    goToStudio();
  };

  // The form's own flag is not enough: form.reset sets it to false while a save is still running
  const saveListing = async (
    values: ListingFormFields,
    targetStatus: ListingStatus,
  ) => {
    setIsSubmitting(true);
    try {
      await persistListing(values, targetStatus);
    } finally {
      setIsSubmitting(false);
    }
  };

  const { form, submitAs } = useListingForm({
    existingListing,
    isEditMode,
    activeStudio: formStudio,
    defaults,
    setSubmitError,
    onSubmit: saveListing,
    onSubmitInvalid: (values, targetStatus) =>
      scrollToFirstError(validateListingForm(values, targetStatus)),
  });
  // Covers the click itself: the page flag is set only after the async validation
  const formSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  const priceStr = useSelector(form.store, (state) => state.values.priceStr);
  const category = useSelector(form.store, (state) => state.values.category);
  const errorCount = useSelector(
    form.store,
    (state) =>
      Object.values(state.fieldMeta).filter(
        (meta) => (meta?.errors.length ?? 0) > 0,
      ).length,
  );

  const bookedCountsBySessionTime = useMemo(
    () => getBookedCountsBySessionTime(existingListing?.sessions),
    [existingListing?.sessions],
  );

  const maxBookedSeats = useMemo(
    () => getMaxBookedSeats(existingListing?.sessions),
    [existingListing?.sessions],
  );

  useEffect(() => {
    if (category === 'Other' && shouldFocusCustomCategoryRef.current) {
      shouldFocusCustomCategoryRef.current = false;
      customCategoryInputRef.current?.focus();
    }
  }, [category]);

  if (
    !loadingInitial &&
    isEditMode &&
    (!existingListing || !existingListing.isHostCreated)
  ) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-secondary text-foreground">
          <Sparkles size={24} />
        </div>
        <h1 className="gs-title mt-5 text-[30px] text-foreground">
          Workshop not found
        </h1>
        <p className="mt-2 max-w-[270px] text-[14px] leading-relaxed text-muted-foreground">
          We couldn&apos;t find this workshop in your Host Studio. It may have
          been deleted.
        </p>
        <Link
          to="/host"
          className="gs-btn mt-7 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
        >
          BACK TO HOST STUDIO
        </Link>
      </div>
    );
  }

  const { parsedPrice } = derivePriceInfo(priceStr);
  const paidPublishBlocked = isPaidPublishBlocked(
    parsedPrice,
    studioVerificationStatus,
  );

  const handleSubmit = async (targetStatus: ListingStatus) => {
    setSubmitError(null);

    if (
      targetStatus === 'published' &&
      !canPublishListing(parsedPrice, studioVerificationStatus) &&
      paidPublishBlocked
    ) {
      setSubmitError(
        'Host Verification is required before publishing a paid workshop. Verify your Studio or save as a draft.',
      );
      return;
    }

    await submitAs(targetStatus);
  };

  return (
    <>
      {loadingInitial && <LoadingScreen message="Loading workshop..." />}
      {/* Hidden, not unmounted, while loading: a form.Field drops its error when it unmounts */}
      <div
        hidden={loadingInitial}
        className="flex min-h-0 flex-1 flex-col bg-background"
      >
        <ListingFormHeader
          isEditMode={isEditMode}
          listingStatus={existingListing?.status}
          onBack={goToStudio}
        />

        <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-8 pt-5">
          <ListingPhotosSection sectionRef={photosRef} form={form} />

          <div className="h-px bg-border/70" />

          <ListingVideoSection sectionRef={videoRef} form={form} />

          <div className="h-px bg-border/70" />

          <ListingBasicsSection
            sectionRef={basicsRef}
            customCategoryInputRef={customCategoryInputRef}
            shouldFocusCustomCategoryRef={shouldFocusCustomCategoryRef}
            form={form}
          />

          <div className="h-px bg-border/70" />

          <ListingLocationSection sectionRef={locationRef} form={form} />

          <div className="h-px bg-border/70" />

          <ListingPricingSection
            sectionRef={pricingRef}
            form={form}
            maxBookedSeats={maxBookedSeats}
            paidPublishBlocked={paidPublishBlocked}
          />

          <div className="h-px bg-border/70" />

          <ListingScheduleSection
            sectionRef={scheduleRef}
            form={form}
            bookedCountsBySessionTime={bookedCountsBySessionTime}
          />

          <div className="h-px bg-border/70" />

          <ListingPromptPaySection
            sectionRef={promptPayRef}
            form={form}
            defaultStudioName={defaultStudioName}
          />

          <div className="h-px bg-border/70" />

          <ListingGuestInfoSection
            form={form}
            expanded={showKnowDetails}
            onToggle={() => setShowKnowDetails((v) => !v)}
          />
        </div>

        <ListingFormFooter
          paidPublishBlocked={paidPublishBlocked}
          studioVerificationStatus={studioVerificationStatus}
          submitError={submitError}
          errorCount={errorCount}
          isEditMode={isEditMode}
          listingStatus={existingListing?.status}
          isSubmitting={isSubmitting || formSubmitting}
          onCancel={goToStudio}
          onSubmit={handleSubmit}
        />
      </div>
    </>
  );
}
