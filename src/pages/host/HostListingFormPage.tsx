import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useFeatureFlag } from '../../hooks/useFeatureFlag';
import { useFreshRead } from '../../hooks/useFreshRead';
import { LoadingScreen } from '../../components/LoadingScreen';
import { track } from '../../services/analytics';
import { useAppStore } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { useOwnDbStudio } from '../../store/useMyStudio';
import {
  hostListingQuery,
  hostStudioQuery,
  storeSavedListing,
  storeSavedStudio,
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
import {
  saveStudioDefaultLocation,
  submitHostApplication,
  updateStudioProfile,
} from '../../services/studioService';
import type { StudioRow } from '../../lib/supabase';
import { ConfirmQrChangeModal } from '../../components/host/ConfirmQrChangeModal';
import {
  clearListingErrors,
  useListingForm,
} from '../../components/host/useListingForm';
import {
  ScheduleImport,
  ScheduleImportRow,
  type ImportedDatesRecord,
  type WorkshopImport,
} from '../../components/host/ScheduleImport';
import { ImportedDates } from '../../components/host/ImportedNotes';
import {
  unusedWorkshops,
  usedTitles,
  type LastScheduleImport,
} from '../../utils/scheduleImportReview';
import {
  useUploadTracker,
  type StartUpload,
} from '../../components/host/useUploadTracker';
import {
  buildWizardSubmissionInput,
  canPublishWizardListing,
  getMaxBookedSeats,
  hasStudioDefaultLocation,
  isWizardPaidPublishBlocked,
  MIN_LISTING_PHOTOS,
  validateDraftListing,
  validatePublishListing,
  validateWizardStep,
  type ListingValidationContext,
  type ListingWizardErrorField,
  type ListingWizardErrors,
  type ListingWizardValues,
} from '../../utils/listingForm';
import { parseCustomCategories } from '../../utils/personalization';
import {
  getSafeGoogleMapsUrl,
  isStudioProfileComplete,
  parseStudioHosts,
} from '../../utils/studioProfile';
import { scrollWithin } from '../../utils/scrollWithin';
import {
  createListingNavState,
  getListingPath,
} from '../../../shared/utils/navigation';
import type {
  Listing,
  ListingScheduleConfig,
  ListingStatus,
  PromptPayQrConfig,
  StudioHostMember,
  StudioVerificationStatus,
} from '../../../shared/types';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { usePageTitle } from '../../hooks/usePageTitle';
import {
  getNextStepId,
  getPrevStepId,
  resolveInitialWizardStep,
  type WizardStepId,
} from '../../components/host/wizard/wizardSteps';
import {
  WizardHeader,
  type WizardSaveStatus,
} from '../../components/host/wizard/WizardHeader';
import {
  WizardActions,
  type WizardPrimaryVariant,
} from '../../components/host/wizard/WizardActions';
import { CompleteStudioProfileStep } from '../../components/host/wizard/CompleteStudioProfileStep';
import { StepCategories } from '../../components/host/wizard/StepCategories';
import { StepHostInfo } from '../../components/host/wizard/StepHostInfo';
import { StepOnlineProfiles } from '../../components/host/wizard/StepOnlineProfiles';
import { StepAboutWorkshop } from '../../components/host/wizard/StepAboutWorkshop';
import { StepHosts } from '../../components/host/wizard/StepHosts';
import { StepMeetingPoint } from '../../components/host/wizard/StepMeetingPoint';
import { StepPhotosVideo } from '../../components/host/wizard/StepPhotosVideo';
import { StepDuration } from '../../components/host/wizard/StepDuration';
import { StepItinerary } from '../../components/host/wizard/StepItinerary';
import { StepIncluded } from '../../components/host/wizard/StepIncluded';
import { StepDatesTimes } from '../../components/host/wizard/StepDatesTimes';
import { StepPricing } from '../../components/host/wizard/StepPricing';
import { StepDiscounts } from '../../components/host/wizard/StepDiscounts';
import { StepPaymentQr } from '../../components/host/wizard/StepPaymentQr';
import { StepPreview } from '../../components/host/wizard/StepPreview';
import { StepPublished } from '../../components/host/wizard/StepPublished';

function extractStepParam(
  search: string,
  state: unknown,
): string | number | null {
  const param = new URLSearchParams(search).get('step');
  if (param !== null && param !== '') return param;
  const stateStep = (state as { step?: unknown } | null)?.step;
  if (typeof stateStep === 'string' || typeof stateStep === 'number') {
    return stateStep;
  }
  return null;
}

function getFirstErrorStepId(
  errors: ListingWizardErrors,
  includeHostProfile: boolean,
): WizardStepId | null {
  if (errors.categories) return includeHostProfile ? 'categories' : 'about';
  if (errors.hostName) return includeHostProfile ? 'host_info' : 'about';
  if (errors.onlineProfiles) {
    return includeHostProfile ? 'online_profiles' : 'about';
  }
  if (
    errors.title ||
    errors.description ||
    errors.youthMinAgeStr ||
    errors.youthMaxAgeStr
  ) {
    return 'about';
  }
  if (errors.hostIds) return 'hosts';
  if (errors.googleMapsUrl || errors.meetingPoint) return 'meeting_point';
  if (errors.images || errors.videoUrl) return 'photos';
  if (errors.durationHours) return 'duration';
  if (errors.sessionTimes) return 'dates';
  if (errors.priceStr || errors.pricingOptions || errors.maxGroupSize) {
    return 'pricing';
  }
  if (errors.earlyBirdPercentStr || errors.duoPriceStr) return 'discounts';
  if (errors.promptPayQr) return 'payment';
  return null;
}

// In this file's chunk, so the screen after a save needs no second download
export { default as HostImportNextPage } from './HostImportNextPage';

// One form per User: typed text, errors and the loaded Listing never carry over to the next User
export default function HostListingFormPage() {
  const { user } = useAuthSession();
  return <UserListingForms key={user?.id ?? 'signed-out'} />;
}

// The save lock is above the Listing key: a save still runs after the Host moves to another Listing
function UserListingForms() {
  const { slug } = useParams<{ slug: string }>();
  const saveRunningRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A new form per Listing, so an upload that ends late cannot reach the next one
  return (
    <ListingFormScreen
      key={slug ?? ''}
      saveRunningRef={saveRunningRef}
      isSubmitting={isSubmitting}
      setIsSubmitting={setIsSubmitting}
    />
  );
}

interface ListingFormScreenProps {
  saveRunningRef: RefObject<boolean>;
  isSubmitting: boolean;
  setIsSubmitting: (next: boolean) => void;
}

function ListingFormScreen({
  saveRunningRef,
  isSubmitting,
  setIsSubmitting,
}: ListingFormScreenProps) {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const justOnboarded = Boolean(
    (location.state as { justOnboarded?: boolean } | null)?.justOnboarded,
  );
  const goToStudio = () =>
    navigate('/host', justOnboarded ? { state: { justOnboarded: true } } : {});
  const { profile, showToast } = useAppStore();
  const { user, authLoading, getUserId } = useAuthSession();
  const dbStudio = useOwnDbStudio();

  const isEditMode = Boolean(slug);

  const [includeHostProfile, setIncludeHostProfile] = useState(false);
  const [gateCompleted, setGateCompleted] = useState(false);
  const [flowInitialized, setFlowInitialized] = useState(isEditMode);
  const [activeStep, setActiveStep] = useState<WizardStepId>(() =>
    resolveInitialWizardStep(
      extractStepParam(location.search, location.state),
      false,
    ),
  );
  const [createdStudio, setCreatedStudio] = useState<StudioRow | null>(null);
  const [publishedListing, setPublishedListing] = useState<Listing | null>(
    null,
  );
  const [savingStudio, setSavingStudio] = useState(false);
  const [addingHost, setAddingHost] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingQrChange, setPendingQrChange] = useState<{
    values: ListingWizardValues;
    targetStatus: ListingStatus;
    savedQr: PromptPayQrConfig;
    nextQr: PromptPayQrConfig;
  } | null>(null);

  const { isUploading, runningRef, startUpload } = useUploadTracker();
  const [photoUploading, setPhotoUploading] = useState(false);
  const anyUploading = isUploading || photoUploading;
  const fileRefusedRef = useRef(false);

  // A save can end after the Host left this form: then it must not move them
  const openRef = useRef(true);
  // Set once a new Listing is saved: the next screen can take a while, and a second save would make a second Listing
  const leaveRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
      if (!leaveRef.current) return;
      leaveRef.current = null;
      saveRunningRef.current = false;
      setIsSubmitting(false);
    };
  }, [saveRunningRef, setIsSubmitting]);
  // The URL changes before the form closes while a lazy page loads
  const savePathRef = useRef('');
  // Back can return to this form while the next screen still loads. It is saved, so move on again
  useEffect(() => {
    const onPopState = () => {
      if (window.location.pathname === savePathRef.current) {
        leaveRef.current?.();
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const noteSavePath = () => {
    savePathRef.current = window.location.pathname;
  };
  const hasLeftForm = () =>
    !openRef.current || window.location.pathname !== savePathRef.current;
  // Only a save from this form: isSubmitting also covers one from an earlier Listing
  const [isSavingHere, setIsSavingHere] = useState(false);
  const [hasSavedHere, setHasSavedHere] = useState(false);

  // What each import put into this form, for the save to tell which titles it used
  const importsRef = useRef<ImportedDatesRecord[]>([]);
  const noteImported = (imported: ImportedDatesRecord) => {
    importsRef.current.push(imported);
  };
  const [workshopImport, setWorkshopImport] = useState<WorkshopImport | null>(
    null,
  );

  const afterSaveRedirectRef = useRef<string | null>(null);
  const primaryButtonRef = useRef<HTMLButtonElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLElement>(null);

  const queryClient = useQueryClient();
  const importEnabled = useFeatureFlag('ai-schedule-import');
  const venuePinEnabled = useFeatureFlag('venue-pin');
  const { t } = useHostListingTranslation();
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
  const [filled, setFilled] = useState(false);
  if (isEditMode && read === 'success' && !filled) {
    setFilled(true);
  }
  const listingData: HostListingData | undefined =
    filled || read === 'success' ? listingQuery.data : undefined;
  const existingListing = isEditMode
    ? (listingData?.listing ?? undefined)
    : undefined;

  // The latest read decides: a Studio that came back with an error still counts, and a failed read falls back to the auth provider's copy
  const queriedStudio = activeQuery.isError
    ? partialOf<HostListingData | HostStudioData>(activeQuery.error)?.studio
    : isEditMode
      ? listingQuery.data?.studio
      : studioQuery.data?.studio;
  // Undefined until the first read has finished: the form fills its Studio fields only from that read
  const formStudio =
    createdStudio ?? (read === null ? undefined : (queriedStudio ?? dbStudio));
  const activeStudio = formStudio ?? dbStudio;
  const studioVerificationStatus: StudioVerificationStatus =
    activeStudio?.verification_status ?? 'unverified';

  const studioLoaded = !loadingInitial && (!user || read === 'success');
  const showCompleteStudioGate =
    !isEditMode &&
    studioLoaded &&
    !gateCompleted &&
    !isStudioProfileComplete(activeStudio);

  if (!isEditMode && !loadingInitial && !flowInitialized) {
    setFlowInitialized(true);
    setIncludeHostProfile(false);
    setActiveStep(
      resolveInitialWizardStep(
        extractStepParam(location.search, location.state),
        false,
      ),
    );
  }

  useEffect(() => {
    if (!flowInitialized) return;
    const param = extractStepParam(location.search, location.state);
    if (param !== null) {
      setActiveStep(resolveInitialWizardStep(param, includeHostProfile));
    }
  }, [
    slug,
    location.search,
    location.state,
    flowInitialized,
    includeHostProfile,
  ]);

  const studioHosts = useMemo<StudioHostMember[]>(() => {
    const parsed = parseStudioHosts(activeStudio?.hosts);
    if (parsed.length > 0) return parsed;
    if (activeStudio) {
      return [
        {
          id: 'owner',
          name: activeStudio.name?.trim() || '',
          bio: activeStudio.bio?.trim() || '',
          ...(activeStudio.photo_url?.trim()
            ? { photoUrl: activeStudio.photo_url.trim() }
            : {}),
          isOwner: true,
        },
      ];
    }
    return [];
  }, [activeStudio]);

  const validationContext = useMemo<ListingValidationContext>(
    () => ({
      studioVerificationStatus,
      studioDefaultGoogleMapsUrl: activeStudio?.default_google_maps_url,
      availableHostIds: studioHosts.map((h) => h.id),
    }),
    [
      studioVerificationStatus,
      activeStudio?.default_google_maps_url,
      studioHosts,
    ],
  );

  const handleStepChange = (nextStep: WizardStepId) => {
    setSubmitError(null);
    setActiveStep(nextStep);
    scrollAreaRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const scrollToFirstError = (errors: ListingWizardErrors) => {
    const step = getFirstErrorStepId(errors, includeHostProfile);
    if (!step) return;
    setActiveStep(step);
    setTimeout(() => {
      const target =
        scrollAreaRef.current?.querySelector<HTMLElement>(
          '[data-field-error]',
        ) ?? null;
      if (target) {
        scrollWithin(scrollAreaRef.current, target, 'center');
      } else {
        scrollAreaRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
      }
    }, 0);
  };

  const persistListing = async (
    values: ListingWizardValues,
    targetStatus: ListingStatus,
  ) => {
    const history = getSessionHistory();
    const dbInput = {
      ownerId: userId,
      ...buildWizardSubmissionInput(values, targetStatus, activeStudio),
      // A venue that is not confirmed yet must not keep the link of its old pin
      ...(venuePinEnabled && values.venueFlexible && { googleMapsUrl: null }),
      ...history,
    };

    // False when another User is signed in: the message would name the earlier User's Listing
    const tellClosedSave = (
      key: 'form.savedAfterClose' | 'form.notSavedAfterClose',
      fileRefused = false,
    ) => {
      if (getUserId() !== userId) return;
      const message = t(key, {
        title: values.title.trim() || t('summary.untitled'),
      });
      showToast(fileRefused ? t('form.fileNotAdded', { message }) : message);
    };

    let result;
    try {
      result =
        isEditMode && existingListing?.id
          ? await updateListingWithSessions(existingListing.id, dbInput)
          : await createListingWithSessions(dbInput);
    } catch (error) {
      if (hasLeftForm()) tellClosedSave('form.notSavedAfterClose');
      throw error;
    }

    if (result.error || !result.listing) {
      afterSaveRedirectRef.current = null;
      noteNewSessions(result.insertedSessions, result.unconfirmedSessions);
      if (result.listingSaved && existingListing?.slug) {
        invalidateListingCache(existingListing.slug);
      }
      setSubmitError(
        result.error || 'Unable to save workshop. Please try again.',
      );
      if (hasLeftForm()) tellClosedSave('form.notSavedAfterClose');
      return;
    }

    noteSavedSessions(
      values.sessionTimes,
      history.removedSessionTimes,
      result.insertedSessions,
    );

    // Saved, so its titles are used, even if the Host already left the form
    const importKey = queryKeys.lastScheduleImport(userId);
    const usedKeys = usedTitles(importsRef.current, values, !isEditMode);
    if (usedKeys.length > 0 && getUserId() === userId) {
      queryClient.setQueryData<LastScheduleImport>(
        importKey,
        (last) =>
          last && {
            ...last,
            used: [...new Set([...(last.used ?? []), ...usedKeys])],
          },
      );
    }

    const safeMapsUrl = getSafeGoogleMapsUrl(values.googleMapsUrl);
    if (
      activeStudio &&
      !hasStudioDefaultLocation(activeStudio) &&
      values.saveLocationAsStudioDefault &&
      safeMapsUrl
    ) {
      try {
        const studioRes = await saveStudioDefaultLocation(userId, {
          googleMapsUrl: safeMapsUrl,
          meetingNote: values.meetingNote,
          loadedGoogleMapsUrl: activeStudio.default_google_maps_url,
        });
        if (studioRes.studio) {
          await storeSavedStudio(queryClient, userId, studioRes.studio);
        }
      } catch {
        // Non-fatal: the workshop itself was saved successfully
      }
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
    if (hasLeftForm()) {
      afterSaveRedirectRef.current = null;
      tellClosedSave('form.savedAfterClose', fileRefusedRef.current);
      return;
    }

    const savedMessage =
      targetStatus === 'published'
        ? isEditMode
          ? t('form.changesPublished')
          : t('form.publishedToDiscover')
        : t('form.savedDraft');
    const redirectPath = afterSaveRedirectRef.current;
    afterSaveRedirectRef.current = null;
    const last = queryClient.getQueryData<LastScheduleImport>(importKey);
    const offerNext =
      importEnabled &&
      !isEditMode &&
      !redirectPath &&
      usedKeys.length > 0 &&
      getUserId() === userId &&
      last !== undefined &&
      unusedWorkshops(last).length > 0;

    if (fileRefusedRef.current) {
      showToast(t('form.fileNotAdded', { message: savedMessage }));
    } else if (!offerNext) {
      showToast(savedMessage);
    }

    if (offerNext) {
      queryClient.setQueryData<LastScheduleImport>(importKey, {
        ...last,
        saved: {
          title: result.listing.title,
          published: targetStatus === 'published',
        },
      });
    }

    // Newly published workshop transitions into Step 14 celebration screen
    const showCelebration =
      targetStatus === 'published' &&
      !offerNext &&
      !redirectPath &&
      !(isEditMode && existingListing?.status === 'published');
    if (showCelebration) {
      setPublishedListing(result.listing);
      setActiveStep('published');
      return;
    }

    const to = offerNext ? '/host/import-next' : (redirectPath ?? '/host');
    const state =
      justOnboarded && (offerNext || !redirectPath)
        ? { justOnboarded: true }
        : null;
    if (!isEditMode) {
      setHasSavedHere(true);
      leaveRef.current = () => navigate(to, { state, replace: true });
    }
    navigate(to, { state, replace: offerNext });
  };

  // The form's own flag is not enough: form.reset sets it to false while a save is still running
  const saveListing = async (
    values: ListingWizardValues,
    targetStatus: ListingStatus,
  ) => {
    if (saveRunningRef.current) return;
    saveRunningRef.current = true;
    fileRefusedRef.current = false;
    setIsSubmitting(true);
    setIsSavingHere(true);
    try {
      await persistListing(values, targetStatus);
    } finally {
      setIsSavingHere(false);
      if (!leaveRef.current) {
        saveRunningRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  // A file that arrives during a save would be left out of it
  const startFileUpload: StartUpload = () => {
    if (saveRunningRef.current) {
      fileRefusedRef.current = true;
      return null;
    }
    setPendingQrChange(null);
    return startUpload();
  };

  // Every save goes through here. A different QR on a Published Paid Listing waits for the Host to confirm
  const confirmOrSave = (
    values: ListingWizardValues,
    targetStatus: ListingStatus,
    qrConfirmed = false,
  ) => {
    if (runningRef.current > 0 || photoUploading) {
      afterSaveRedirectRef.current = null;
      return;
    }
    const savedQr =
      existingListing?.status === 'published'
        ? existingListing.promptPayQr
        : undefined;
    const nextQr = buildWizardSubmissionInput(
      values,
      targetStatus,
      activeStudio,
    ).promptPayQr;
    if (
      !qrConfirmed &&
      savedQr?.qrImageUrl &&
      nextQr &&
      nextQr.qrImageUrl !== savedQr.qrImageUrl
    ) {
      setPendingQrChange({ values, targetStatus, savedQr, nextQr });
      return;
    }
    return saveListing(values, targetStatus);
  };

  const {
    form,
    submitAs,
    loadedListing,
    noteRemovedSessionTimes,
    noteNewSessions,
    noteSavedSessions,
    getSessionHistory,
  } = useListingForm({
    existingListing,
    isEditMode,
    includeHostProfile,
    activeStudio: formStudio,
    validationContext,
    setSubmitError,
    onSubmit: confirmOrSave,
    onSubmitInvalid: (values, targetStatus) => {
      afterSaveRedirectRef.current = null;
      const context = { ...validationContext, savedListing: loadedListing };
      const errors =
        targetStatus === 'paused'
          ? validateDraftListing(values, context)
          : validatePublishListing(values, context);
      scrollToFirstError(errors);
    },
  });

  const sessionTimes = useSelector(
    form.store,
    (state) => state.values.sessionTimes,
  );
  const importedRows =
    workshopImport?.rows.filter((row) =>
      sessionTimes[row.date]?.includes(row.time),
    ) ?? [];

  const applyWorkshopImport = (imported: WorkshopImport) => {
    if (imported.replaces) {
      const times = imported.schedule?.sessionTimes;
      if (times) {
        noteRemovedSessionTimes(
          importsRef.current
            .flatMap(({ added }) => added)
            .filter(({ date, time }) => !times[date]?.includes(time))
            .map(({ date, time }) => `${date}|${time}`),
        );
      }
      importsRef.current = [];
    }
    noteImported(imported);
    form.setFieldValue('title', imported.title, { dontValidate: true });
    clearListingErrors(form, 'title');
    if (imported.schedule) {
      const { sessionTimes: times, scheduleConfig } = imported.schedule;
      form.setFieldValue('sessionTimes', times, { dontValidate: true });
      form.setFieldValue('scheduleConfig', scheduleConfig, {
        dontValidate: true,
      });
      clearListingErrors(form, 'sessionTimes');
    }
    setWorkshopImport(imported);
  };

  const changeSchedule = (
    nextTimes: Record<string, string[]>,
    nextConfig: ListingScheduleConfig,
  ) => {
    noteRemovedSessionTimes(
      Object.entries(form.state.values.sessionTimes).flatMap(
        ([dateIso, times]) =>
          times
            .filter((time) => !nextTimes[dateIso]?.includes(time))
            .map((time) => `${dateIso}|${time}`),
      ),
    );
    form.setFieldValue('sessionTimes', nextTimes, { dontValidate: true });
    form.setFieldValue('scheduleConfig', nextConfig, { dontValidate: true });
    if (Object.values(nextTimes).some((times) => times.length > 0)) {
      clearListingErrors(form, 'sessionTimes');
    }
  };

  const formSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  const pricingMode = useSelector(
    form.store,
    (state) => state.values.pricingMode,
  );
  const priceStr = useSelector(form.store, (state) => state.values.priceStr);
  const pricingOptions = useSelector(
    form.store,
    (state) => state.values.pricingOptions,
  );
  const fieldMeta = useSelector(form.store, (state) => state.fieldMeta);

  const errorCount = Object.values(fieldMeta).filter(
    (meta) => (meta?.errors.length ?? 0) > 0,
  ).length;

  const maxBookedSeats = getMaxBookedSeats(
    existingListing?.sessions,
    existingListing?.status,
  );

  usePageTitle(
    isEditMode && !loadingInitial && !existingListing?.isHostCreated
      ? t('host:workshopNotFound')
      : t(isEditMode ? 'header.edit' : 'header.new'),
  );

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
          {t('host:workshopNotFound')}
        </h1>
        <p className="mt-2 max-w-[270px] text-[14px] leading-relaxed text-muted-foreground">
          {t('form.notFoundBody')}
        </p>
        <Link
          to="/host"
          className="gs-btn mt-7 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
        >
          {t('host:backToStudio')}
        </Link>
      </div>
    );
  }

  const pricingValues = { pricingMode, priceStr, pricingOptions };
  const paidPublishBlocked = isWizardPaidPublishBlocked(
    pricingValues,
    studioVerificationStatus,
  );

  const handleSubmit = async (targetStatus: ListingStatus) => {
    noteSavePath();
    setSubmitError(null);

    if (
      targetStatus === 'published' &&
      !canPublishWizardListing(pricingValues, studioVerificationStatus) &&
      paidPublishBlocked
    ) {
      setSubmitError(
        'Host Verification is required before publishing a paid workshop. Verify your Studio or save as a draft.',
      );
      return;
    }

    await submitAs(targetStatus);
  };

  const handleSaveDraftAndVerify = async () => {
    noteSavePath();
    setSubmitError(null);
    const title = form.state.values.title.trim();
    if (!title) {
      navigate('/host/verify');
      return;
    }
    if (studioVerificationStatus !== 'approved') {
      form.setFieldValue('priceStr', '0', { dontValidate: true });
      form.setFieldValue(
        'pricingOptions',
        form.state.values.pricingOptions.map((opt) => ({
          ...opt,
          priceStr: '0',
        })),
        { dontValidate: true },
      );
    }
    afterSaveRedirectRef.current = '/host/verify';
    await submitAs(
      existingListing?.status === 'published' ? 'published' : 'paused',
    );
  };

  const savePhase1Studio = async () => {
    if (!userId) return true;
    const values = form.state.values;
    const input = {
      name: values.hostName?.trim() || '',
      bio: values.hostBio?.trim() || '',
      primaryNeighborhood: activeStudio?.primary_neighborhood?.trim() || 'Ari',
      teachingCategories: values.categories,
      customCategories: parseCustomCategories(values.customCategoriesText),
    };
    setSavingStudio(true);
    try {
      const res = activeStudio
        ? await updateStudioProfile(userId, input)
        : await submitHostApplication(userId, input);
      if (res.error) {
        setSubmitError(res.error);
        return false;
      }
      if (res.studio) {
        setCreatedStudio(res.studio);
        await storeSavedStudio(queryClient, userId, res.studio);
      }
      return true;
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('form.saveFailed'));
      return false;
    } finally {
      setSavingStudio(false);
    }
  };

  const handleAddHost = async (
    member: Omit<StudioHostMember, 'id' | 'isOwner'>,
  ): Promise<{ error: string | null }> => {
    if (!userId || !activeStudio) {
      return { error: t('form.saveFailed') };
    }
    const name = member.name.trim();
    if (!name) {
      return { error: t('wizard.hosts.nameRequired') };
    }
    const newId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `host-${crypto.randomUUID().slice(0, 8)}`
        : `host-${Date.now().toString(36)}`;
    const newHost: StudioHostMember = {
      id: newId,
      name,
      bio: member.bio.trim(),
      ...(member.photoUrl?.trim() ? { photoUrl: member.photoUrl.trim() } : {}),
    };
    const nextHosts = [...studioHosts, newHost];
    setAddingHost(true);
    try {
      const res = await updateStudioProfile(userId, {
        name: activeStudio.name,
        primaryNeighborhood: activeStudio.primary_neighborhood,
        teachingCategories: activeStudio.teaching_categories,
        hosts: nextHosts,
      });
      if (res.error || !res.studio) {
        return { error: res.error ?? t('form.saveFailed') };
      }
      setCreatedStudio(res.studio);
      await storeSavedStudio(queryClient, userId, res.studio);
      const currentIds = form.state.values.hostIds ?? [];
      if (!currentIds.includes(newId)) {
        form.setFieldValue('hostIds', [...currentIds, newId], {
          dontValidate: true,
        });
        clearListingErrors(form, 'hostIds');
      }
      return { error: null };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : t('form.saveFailed'),
      };
    } finally {
      setAddingHost(false);
    }
  };

  const prevStep = getPrevStepId(activeStep, includeHostProfile);
  const nextStep = getNextStepId(activeStep, includeHostProfile);

  const handleStepBack = () => {
    if (prevStep) {
      handleStepChange(prevStep);
    } else {
      goToStudio();
    }
  };

  const handleSaveAndExit = async () => {
    if (isEditMode && existingListing?.status === 'published') {
      goToStudio();
      return;
    }
    if (!isEditMode && !form.state.values.title.trim()) {
      goToStudio();
      return;
    }
    await handleSubmit('paused');
  };

  const handlePrimaryAction = async () => {
    setSubmitError(null);

    if (activeStep === 'preview') {
      await handleSubmit('published');
      return;
    }

    const stepErrors = validateWizardStep(activeStep, form.state.values, {
      ...validationContext,
      savedListing: loadedListing,
    });
    const errorEntries = Object.entries(stepErrors);
    if (errorEntries.length > 0) {
      for (const [fieldName, message] of errorEntries) {
        form.setFieldMeta(fieldName as ListingWizardErrorField, (prev) => ({
          ...prev,
          errorMap: { ...prev.errorMap, onSubmit: message },
        }));
      }
      setTimeout(() => {
        const target =
          scrollAreaRef.current?.querySelector<HTMLElement>(
            '[data-field-error]',
          );
        if (target) {
          scrollWithin(scrollAreaRef.current, target, 'center');
        }
      }, 0);
      return;
    }

    if (activeStep === 'online_profiles' && includeHostProfile) {
      const ok = await savePhase1Studio();
      if (!ok) return;
    }

    if (nextStep) {
      handleStepChange(nextStep);
    }
  };

  const primaryVariant: WizardPrimaryVariant =
    activeStep === 'payment'
      ? 'preview'
      : activeStep === 'preview'
        ? isEditMode && existingListing?.status === 'published'
          ? 'save'
          : 'publish'
        : 'continue';

  const saveStatus: WizardSaveStatus =
    isSubmitting || formSubmitting || savingStudio
      ? 'saving'
      : existingListing?.status === 'published'
        ? 'published'
        : 'draft';

  const isPublishedScreen =
    activeStep === 'published' && publishedListing !== null;

  const handleCompleteStudioGate = async (savedStudio: StudioRow) => {
    setCreatedStudio(savedStudio);
    setGateCompleted(true);
    setIncludeHostProfile(false);
    setActiveStep('about');
    if (userId) {
      await storeSavedStudio(queryClient, userId, savedStudio);
    }
  };

  const handleCopyPublishedLink = async () => {
    if (!publishedListing) return;
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const url = `${window.location.origin}${base}${getListingPath(publishedListing.slug)}`;
    try {
      await navigator.clipboard?.writeText(url);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts
    }
    showToast(t('wizard.published.linkCopied'));
  };

  return (
    <>
      {loadingInitial && <LoadingScreen message={t('form.loading')} />}

      {!loadingInitial && isPublishedScreen && publishedListing && (
        <StepPublished
          listing={publishedListing}
          onCopyLink={handleCopyPublishedLink}
          onViewLive={() =>
            navigate(getListingPath(publishedListing.slug), {
              state: createListingNavState('/host'),
            })
          }
          onGoToStudio={goToStudio}
        />
      )}

      {!loadingInitial && showCompleteStudioGate && (
        <CompleteStudioProfileStep
          studio={activeStudio}
          userId={userId}
          fallbackOwnerName={profile?.name}
          onComplete={handleCompleteStudioGate}
          onCancel={goToStudio}
        />
      )}

      {/* Hidden, not unmounted, while loading, on Studio gate, or on Published: a form.Field drops its error when it unmounts */}
      <div
        hidden={loadingInitial || isPublishedScreen || showCompleteStudioGate}
        className="flex min-h-0 flex-1 flex-col bg-background"
      >
        <WizardHeader
          isEditMode={isEditMode}
          activeStep={activeStep}
          includeHostProfile={includeHostProfile}
          saveStatus={saveStatus}
          isSaving={
            isSavingHere || hasSavedHere || formSubmitting || savingStudio
          }
          isUploading={anyUploading}
          onBack={handleStepBack}
          onSaveAndExit={() => void handleSaveAndExit()}
        />

        <div
          ref={scrollAreaRef}
          role="region"
          aria-label={t('form.scrollArea')}
          tabIndex={0}
          className="relative flex-1 overflow-y-auto px-6 pt-4 pb-8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
        >
          {/* All steps stay mounted and are hidden via CSS so form.Field preserves values and errors */}
          <div
            data-wizard-step="categories"
            hidden={activeStep !== 'categories'}
            aria-hidden={activeStep !== 'categories'}
          >
            <StepCategories
              form={form}
              hostSpecialties={activeStudio?.custom_categories ?? []}
            />
          </div>

          <div
            data-wizard-step="host_info"
            hidden={activeStep !== 'host_info'}
            aria-hidden={activeStep !== 'host_info'}
          >
            <StepHostInfo form={form} />
          </div>

          <div
            data-wizard-step="online_profiles"
            hidden={activeStep !== 'online_profiles'}
            aria-hidden={activeStep !== 'online_profiles'}
          >
            <StepOnlineProfiles form={form} />
          </div>

          <div
            data-wizard-step="about"
            hidden={activeStep !== 'about'}
            aria-hidden={activeStep !== 'about'}
          >
            <StepAboutWorkshop
              form={form}
              importSlot={
                !isEditMode ? (
                  <div className="space-y-3">
                    <ScheduleImportRow
                      approved={studioVerificationStatus === 'approved'}
                      ready={!loadingInitial}
                      imported={importedRows}
                      getTitle={() => {
                        const { title } = form.state.values;
                        return workshopImport?.fromSchedule &&
                          title === workshopImport.title
                          ? ''
                          : title;
                      }}
                      getSchedule={() => form.state.values}
                      getAdded={() =>
                        importsRef.current.flatMap(({ added }) => added)
                      }
                      onUse={applyWorkshopImport}
                    />
                    {importedRows.length > 0 && (
                      <ImportedDates
                        rows={importedRows}
                        onOpen={() => handleStepChange('dates')}
                      />
                    )}
                  </div>
                ) : undefined
              }
            />
          </div>

          <div
            data-wizard-step="hosts"
            hidden={activeStep !== 'hosts'}
            aria-hidden={activeStep !== 'hosts'}
          >
            <StepHosts
              form={form}
              hosts={studioHosts}
              userId={userId}
              onAddHost={handleAddHost}
              isAddingHost={addingHost}
            />
          </div>

          <div
            data-wizard-step="meeting_point"
            hidden={activeStep !== 'meeting_point'}
            aria-hidden={activeStep !== 'meeting_point'}
          >
            <StepMeetingPoint form={form} />
          </div>

          <div
            data-wizard-step="photos"
            hidden={activeStep !== 'photos'}
            aria-hidden={activeStep !== 'photos'}
          >
            <StepPhotosVideo
              form={form}
              userId={userId}
              listingSlug={slug}
              onUploadStateChange={setPhotoUploading}
            />
          </div>

          <div
            data-wizard-step="duration"
            hidden={activeStep !== 'duration'}
            aria-hidden={activeStep !== 'duration'}
          >
            <StepDuration form={form} />
          </div>

          <div
            data-wizard-step="itinerary"
            hidden={activeStep !== 'itinerary'}
            aria-hidden={activeStep !== 'itinerary'}
          >
            <StepItinerary form={form} />
          </div>

          <div
            data-wizard-step="included"
            hidden={activeStep !== 'included'}
            aria-hidden={activeStep !== 'included'}
          >
            <StepIncluded form={form} />
          </div>

          <div
            data-wizard-step="dates"
            hidden={activeStep !== 'dates'}
            aria-hidden={activeStep !== 'dates'}
          >
            <StepDatesTimes
              form={form}
              existingSessions={existingListing?.sessions}
              isEditMode={isEditMode}
              onRemoveSessionTime={(key) => noteRemovedSessionTimes([key])}
              importSlot={
                isEditMode && importEnabled ? (
                  <ScheduleImport
                    approved={studioVerificationStatus === 'approved'}
                    getSchedule={() => form.state.values}
                    onChange={changeSchedule}
                    onImported={noteImported}
                  />
                ) : undefined
              }
            />
          </div>

          <div
            data-wizard-step="pricing"
            hidden={activeStep !== 'pricing'}
            aria-hidden={activeStep !== 'pricing'}
          >
            <StepPricing
              form={form}
              priceInputRef={priceInputRef}
              studioVerificationStatus={studioVerificationStatus}
              maxBookedSeats={maxBookedSeats}
              isPublished={
                isEditMode && existingListing?.status === 'published'
              }
              isSubmitting={isSubmitting || formSubmitting}
              isUploading={anyUploading}
              onSaveDraftAndVerify={() => void handleSaveDraftAndVerify()}
            />
          </div>

          <div
            data-wizard-step="discounts"
            hidden={activeStep !== 'discounts'}
            aria-hidden={activeStep !== 'discounts'}
          >
            <StepDiscounts form={form} />
          </div>

          <div
            data-wizard-step="payment"
            hidden={activeStep !== 'payment'}
            aria-hidden={activeStep !== 'payment'}
          >
            <StepPaymentQr
              form={form}
              studio={activeStudio}
              onUploadStart={startFileUpload}
              isSaving={isSubmitting || formSubmitting}
            />
          </div>

          <div
            data-wizard-step="preview"
            hidden={activeStep !== 'preview'}
            aria-hidden={activeStep !== 'preview'}
          >
            <StepPreview
              sectionRef={previewRef}
              form={form}
              studio={activeStudio}
              onJumpToStep={handleStepChange}
            />
          </div>
        </div>

        <form.Subscribe
          selector={(state) =>
            (activeStep === 'about' &&
              (!state.values.title.trim() ||
                !state.values.description.trim())) ||
            (activeStep === 'hosts' &&
              studioHosts.length > 0 &&
              (state.values.hostIds ?? []).length === 0) ||
            (activeStep === 'meeting_point' &&
              !state.values.venueFlexible &&
              !state.values.meetingPoint.trim()) ||
            (activeStep === 'photos' &&
              state.values.images.length < MIN_LISTING_PHOTOS)
          }
        >
          {(continueDisabled) => (
            <WizardActions
              showBack={true}
              isFirstStep={prevStep === null}
              backDisabled={
                isSavingHere || hasSavedHere || formSubmitting || savingStudio
              }
              onBack={handleStepBack}
              primaryVariant={primaryVariant}
              primaryDisabled={continueDisabled}
              primaryButtonRef={primaryButtonRef}
              onPrimary={handlePrimaryAction}
              onSaveDraft={
                !(isEditMode && existingListing?.status === 'published')
                  ? () => handleSubmit('paused')
                  : undefined
              }
              paidPublishBlocked={
                activeStep === 'preview' ? paidPublishBlocked : false
              }
              studioVerificationStatus={studioVerificationStatus}
              submitError={submitError}
              errorCount={errorCount}
              isSubmitting={isSubmitting || formSubmitting || savingStudio}
              isUploading={anyUploading}
            />
          )}
        </form.Subscribe>
      </div>

      {pendingQrChange && (
        <ConfirmQrChangeModal
          savedQr={pendingQrChange.savedQr}
          nextQr={pendingQrChange.nextQr}
          returnFocusRef={primaryButtonRef}
          onCancel={() => {
            afterSaveRedirectRef.current = null;
            setPendingQrChange(null);
          }}
          onConfirm={() => {
            const { values, targetStatus } = pendingQrChange;
            setPendingQrChange(null);
            const passed =
              targetStatus === 'published' &&
              validatePublishListing(values, {
                ...validationContext,
                savedListing: loadedListing,
              }).sessionTimes;
            if (passed) void submitAs(targetStatus);
            else void confirmOrSave(values, targetStatus, true);
          }}
        />
      )}
    </>
  );
}
