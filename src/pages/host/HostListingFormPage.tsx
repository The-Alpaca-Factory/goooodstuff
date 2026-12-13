import { useEffect, useMemo, useRef, useState } from 'react';
import { track } from '../../services/analytics';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2, Sparkles } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useAuthSession, useAccount } from '../../store/auth';
import { isSupabaseConfigured, type StudioRow } from '../../lib/supabase';
import { fetchMyStudio } from '../../services/studioService';
import {
  createListingWithSessions,
  fetchMyListingBySlug,
  updateListingWithSessions,
} from '../../services/hostListingsService';
import { formatCancellationPolicyLabel } from '../../data/listings';
import { ListingBasicsSection } from '../../components/host/ListingBasicsSection';
import { ListingFormFooter } from '../../components/host/ListingFormFooter';
import { ListingFormHeader } from '../../components/host/ListingFormHeader';
import { ListingGuestInfoSection } from '../../components/host/ListingGuestInfoSection';
import { ListingLocationSection } from '../../components/host/ListingLocationSection';
import { ListingPhotosSection } from '../../components/host/ListingPhotosSection';
import { ListingPricingSection } from '../../components/host/ListingPricingSection';
import { ListingPromptPaySection } from '../../components/host/ListingPromptPaySection';
import { ListingScheduleSection } from '../../components/host/ListingScheduleSection';
import { useListingFormState } from '../../components/host/useListingFormState';
import {
  getNeighborhoodMapPos,
  isPresetNeighborhood,
} from '../../utils/neighborhoods';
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
} from '../../utils/listingForm';
import type {
  CreateHostListingInput,
  Listing,
  ListingStatus,
  StudioVerificationStatus,
} from '../../types';

export default function HostListingFormPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const {
    profile,
    getListing,
    createHostListing,
    updateHostListing,
    refreshPublicListings,
    showToast,
  } = useAppStore();
  const { user, authLoading } = useAuthSession();
  const { dbStudio } = useAccount();

  const isEditMode = Boolean(slug);

  const [dbStudioState, setDbStudioState] = useState<StudioRow | null>(
    dbStudio,
  );
  const [dbListing, setDbListing] = useState<Listing | null>(null);
  const [loadingInitial, setLoadingInitial] =
    useState<boolean>(isSupabaseConfigured);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoadingInitial(false);
      return;
    }
    if (authLoading) return;
    if (!user) {
      setLoadingInitial(false);
      return;
    }

    let cancelled = false;
    setLoadingInitial(true);

    const run = async () => {
      if (isEditMode && slug) {
        const res = await fetchMyListingBySlug(slug);
        if (cancelled) return;
        setDbStudioState(res.studio ?? dbStudio);
        setDbListing(res.listing);
      } else {
        const res = await fetchMyStudio();
        if (cancelled) return;
        setDbStudioState(res.studio ?? dbStudio);
      }
      if (!cancelled) {
        setLoadingInitial(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, slug, user, authLoading, dbStudio]);

  const localListing = useMemo(
    () => (isEditMode && !isSupabaseConfigured ? getListing(slug) : undefined),
    [isEditMode, getListing, slug],
  );

  const existingListing = isSupabaseConfigured
    ? (dbListing ?? undefined)
    : localListing;

  const activeStudio = dbStudioState ?? dbStudio;
  const studioVerificationStatus: StudioVerificationStatus =
    (isSupabaseConfigured
      ? activeStudio?.verification_status
      : profile.studioVerificationStatus) ?? 'unverified';

  const defaults = resolveListingFormDefaults(profile, activeStudio);
  const { defaultStudioName } = defaults;

  const form = useListingFormState({
    existingListing,
    isEditMode,
    activeStudio,
    defaults,
    setSubmitError,
  });
  const {
    images,
    title,
    category,
    customCategoryLabel,
    hostName,
    hostBio,
    tagline,
    level,
    neighborhood,
    isOtherNeighborhood,
    customNeighborhood,
    meetingPoint,
    meetingNote,
    priceStr,
    youthAllowed,
    durationHours,
    maxGroupSize,
    cancellationPolicy,
    sessionTimes,
    promptPayQr,
    steps,
    included,
    takeHome,
    goodToKnow,
    errors,
    setErrors,
  } = form;

  // Section refs for smooth scroll to first validation error
  const photosRef = useRef<HTMLElement>(null);
  const basicsRef = useRef<HTMLElement>(null);
  const locationRef = useRef<HTMLElement>(null);
  const pricingRef = useRef<HTMLElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const promptPayRef = useRef<HTMLElement>(null);
  const customCategoryInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusCustomCategoryRef = useRef(false);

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

  if (loadingInitial) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <Loader2 size={28} className="animate-spin text-muted-foreground" />
        <p className="mt-3 text-[13px] font-semibold text-muted-foreground">
          Loading workshop...
        </p>
      </div>
    );
  }

  if (isEditMode && (!existingListing || !existingListing.isHostCreated)) {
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

  const clearError = (...keys: Array<keyof FormErrors>) => {
    setErrors((prev) => {
      const copy = { ...prev };
      for (const key of keys) delete copy[key];
      return copy;
    });
  };

  const scrollToFirstError = (nextErrors: FormErrors) => {
    const section = getFirstErrorSection(nextErrors);
    const refs = {
      photos: photosRef,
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

    const nextErrors = validateListingForm(form, targetStatus);
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      scrollToFirstError(nextErrors);
      return;
    }

    const {
      cleanNeighborhood,
      cleanCustomCategoryLabel,
      roundedPrice,
      cleanAbout,
      resolvedTagline,
      resolvedYouthNote,
    } = buildListingSubmissionFields({
      neighborhoodText: isOtherNeighborhood ? customNeighborhood : neighborhood,
      category,
      customCategoryLabel,
      tagline,
      hostName,
      defaultStudioName,
      title,
      parsedPrice,
      youthAllowed,
      steps,
      included,
      takeHome,
      goodToKnow,
    });
    const resolvedMapPos = getNeighborhoodMapPos(
      cleanNeighborhood,
      isEditMode &&
        existingListing?.mapPos &&
        !isPresetNeighborhood(cleanNeighborhood)
        ? existingListing.mapPos
        : { x: 50, y: 50 },
    );

    if (isSupabaseConfigured) {
      setIsSubmitting(true);
      try {
        const dbInput = {
          title: title.trim(),
          tagline: resolvedTagline,
          category,
          customCategoryLabel: cleanCustomCategoryLabel,
          neighborhood: cleanNeighborhood,
          meetingPoint: meetingPoint.trim(),
          meetingNote: meetingNote.trim() || undefined,
          level,
          price: roundedPrice,
          youthAllowed,
          youthPrice: youthAllowed
            ? Math.round(roundedPrice / 2)
            : roundedPrice,
          youthNote: resolvedYouthNote,
          durationHours,
          maxGroupSize,
          cancellationPolicy,
          images,
          about: cleanAbout,
          promptPayQr: promptPayQr?.qrImageUrl ? promptPayQr : null,
          status: targetStatus,
          slots: sessionTimes,
        };

        const result =
          isEditMode && existingListing?.id
            ? await updateListingWithSessions(existingListing.id, dbInput)
            : await createListingWithSessions(dbInput);

        if (result.error || !result.listing) {
          setSubmitError(
            result.error || 'Unable to save workshop. Please try again.',
          );
          return;
        }

        if (!isEditMode) track('listing_created');
        await refreshPublicListings();
        showToast(
          targetStatus === 'published'
            ? isEditMode
              ? 'Workshop changes published'
              : 'Workshop published to Discover'
            : 'Workshop saved as draft',
        );
        navigate('/host');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Local demo fallback when Supabase is not configured
    const payload: CreateHostListingInput = {
      title: title.trim(),
      category,
      customCategoryLabel: cleanCustomCategoryLabel,
      hostName: hostName.trim() || defaultStudioName,
      hostBio: hostBio.trim() || undefined,
      neighborhood: cleanNeighborhood,
      meetingPoint: meetingPoint.trim(),
      meetingNote: meetingNote.trim() || undefined,
      tagline: resolvedTagline,
      level,
      price: roundedPrice,
      youthAllowed,
      youthNote: resolvedYouthNote,
      durationHours,
      maxGroupSize,
      mapPos: resolvedMapPos,
      images,
      slots: sessionTimes,
      about: cleanAbout,
      cancellationPolicy: formatCancellationPolicyLabel(cancellationPolicy),
      status: targetStatus,
      promptPayQr: promptPayQr?.qrImageUrl ? promptPayQr : undefined,
    };

    if (isEditMode && slug) {
      updateHostListing(slug, payload);
    } else {
      createHostListing(payload);
    }

    navigate('/host');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <ListingFormHeader
        isEditMode={isEditMode}
        listingStatus={existingListing?.status}
        onBack={() => navigate('/host')}
      />

      <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-8 pt-5">
        <ListingPhotosSection
          sectionRef={photosRef}
          form={form}
          clearError={clearError}
        />

        <div className="h-px bg-border/70" />

        <ListingBasicsSection
          sectionRef={basicsRef}
          customCategoryInputRef={customCategoryInputRef}
          shouldFocusCustomCategoryRef={shouldFocusCustomCategoryRef}
          form={form}
          clearError={clearError}
        />

        <div className="h-px bg-border/70" />

        <ListingLocationSection
          sectionRef={locationRef}
          form={form}
          clearError={clearError}
        />

        <div className="h-px bg-border/70" />

        <ListingPricingSection
          sectionRef={pricingRef}
          form={form}
          clearError={clearError}
          maxBookedSeats={maxBookedSeats}
          paidPublishBlocked={paidPublishBlocked}
        />

        <div className="h-px bg-border/70" />

        <ListingScheduleSection
          sectionRef={scheduleRef}
          form={form}
          clearError={clearError}
          bookedCountsBySessionTime={bookedCountsBySessionTime}
        />

        <div className="h-px bg-border/70" />

        <ListingPromptPaySection
          sectionRef={promptPayRef}
          form={form}
          clearError={clearError}
          defaultStudioName={defaultStudioName}
        />

        <div className="h-px bg-border/70" />

        <ListingGuestInfoSection form={form} />
      </div>

      <ListingFormFooter
        paidPublishBlocked={paidPublishBlocked}
        studioVerificationStatus={studioVerificationStatus}
        submitError={submitError}
        errorCount={Object.keys(errors).length}
        isEditMode={isEditMode}
        listingStatus={existingListing?.status}
        isSubmitting={isSubmitting}
        onCancel={() => navigate('/host')}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
