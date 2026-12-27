import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-form';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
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
import { saveStudioDefaultLocation } from '../../services/studioService';
import { ConfirmQrChangeModal } from '../../components/host/ConfirmQrChangeModal';
import { ListingBasicsSection } from '../../components/host/ListingBasicsSection';
import { ListingFormFooter } from '../../components/host/ListingFormFooter';
import { ListingFormHeader } from '../../components/host/ListingFormHeader';
import { ListingLocationSection } from '../../components/host/ListingLocationSection';
import { ListingPhotosSection } from '../../components/host/ListingPhotosSection';
import { ListingVideoSection } from '../../components/host/ListingVideoSection';
import { ListingPricingSection } from '../../components/host/ListingPricingSection';
import { ListingPromptPaySection } from '../../components/host/ListingPromptPaySection';
import { ListingScheduleSection } from '../../components/host/ListingScheduleSection';
import {
  clearListingErrors,
  useListingForm,
} from '../../components/host/useListingForm';
import {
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
  getBookedCountsBySessionTime,
  getFirstWizardErrorStep,
  getMaxBookedSeats,
  getStartedSessionKeys,
  hasStudioDefaultLocation,
  isWizardPaidPublishBlocked,
  needsUpcomingSession,
  validateDraftListing,
  validatePublishListing,
  type ListingValidationContext,
  type ListingWizardErrors,
  type ListingWizardValues,
  type WizardStep,
} from '../../utils/listingForm';
import { getSafeGoogleMapsUrl } from '../../utils/studioProfile';
import { scrollWithin, type ScrollBlock } from '../../utils/scrollWithin';
import type {
  ListingStatus,
  PromptPayQrConfig,
  StudioVerificationStatus,
} from '../../../shared/types';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';
import { usePageTitle } from '../../hooks/usePageTitle';

function parseInitialStep(search: string, state: unknown): WizardStep {
  const param = new URLSearchParams(search).get('step');
  if (param === '1' || param === '2' || param === '3') {
    return Number(param) as WizardStep;
  }
  const stateStep = (state as { step?: unknown } | null)?.step;
  if (stateStep === 1 || stateStep === 2 || stateStep === 3) {
    return stateStep;
  }
  return 1;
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
  const { showToast } = useAppStore();
  const { user, authLoading, getUserId } = useAuthSession();
  const dbStudio = useOwnDbStudio();

  const isEditMode = Boolean(slug);

  const [activeStep, setActiveStep] = useState<WizardStep>(() =>
    parseInitialStep(location.search, location.state),
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingQrChange, setPendingQrChange] = useState<{
    values: ListingWizardValues;
    targetStatus: ListingStatus;
    savedQr: PromptPayQrConfig;
    nextQr: PromptPayQrConfig;
  } | null>(null);

  const { isUploading, runningRef, startUpload } = useUploadTracker();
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

  // What each import put into this form, for the save to tell which titles it used
  const importsRef = useRef<ImportedDatesRecord[]>([]);
  const noteImported = (imported: ImportedDatesRecord) => {
    importsRef.current.push(imported);
  };
  const [workshopImport, setWorkshopImport] = useState<WorkshopImport | null>(
    null,
  );

  const afterSaveRedirectRef = useRef<string | null>(null);
  const saveChangesRef = useRef<HTMLButtonElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveStep(parseInitialStep(location.search, location.state));
  }, [slug, location.search, location.state]);

  const queryClient = useQueryClient();
  const importEnabled = useFeatureFlag('ai-schedule-import');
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

  // Decided once, when the first read ends, so a later read cannot move a Host who is typing
  const [studioGate, setStudioGate] = useState<'open' | 'onboard' | null>(null);
  if (!isEditMode && user && !loadingInitial && studioGate === null) {
    setStudioGate(
      read === 'success' && !studioQuery.data?.studio ? 'onboard' : 'open',
    );
  }

  // The latest read decides: a Studio that came back with an error still counts, and a failed read falls back to the auth provider's copy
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

  const validationContext = useMemo<ListingValidationContext>(
    () => ({
      studioVerificationStatus,
      studioDefaultGoogleMapsUrl: activeStudio?.default_google_maps_url,
    }),
    [studioVerificationStatus, activeStudio?.default_google_maps_url],
  );

  // Section & field refs for smooth scroll/focus to first validation error
  const photosRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLElement>(null);
  const basicsRef = useRef<HTMLElement>(null);
  const locationRef = useRef<HTMLElement>(null);
  const scheduleRef = useRef<HTMLElement>(null);
  const pricingRef = useRef<HTMLElement>(null);
  const promptPayRef = useRef<HTMLElement>(null);

  const titleInputRef = useRef<HTMLInputElement>(null);
  const descriptionInputRef = useRef<HTMLTextAreaElement>(null);
  const googleMapsInputRef = useRef<HTMLInputElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);

  const scrollToFirstError = (errors: ListingWizardErrors) => {
    const step = getFirstWizardErrorStep(errors);
    if (!step) return;

    const focusAndScroll = () => {
      const scrollTo = (target: HTMLElement | null, block: ScrollBlock) =>
        scrollWithin(scrollAreaRef.current, target, block);
      // A long list shows its error at the end; a section can also hold an older alert
      const scrollToMessage = (section: HTMLElement | null) =>
        scrollTo(
          section?.querySelector<HTMLElement>('[data-field-error]') ?? section,
          'center',
        );
      const scrollAndFocus = (
        field: HTMLElement | null,
        target: HTMLElement | null = field,
        block: ScrollBlock = 'center',
      ) => {
        scrollTo(target, block);
        field?.focus({ preventScroll: true });
      };

      if (errors.images) {
        scrollTo(photosRef.current, 'start');
      } else if (errors.videoUrl) {
        scrollTo(videoRef.current, 'start');
      } else if (errors.title) {
        scrollAndFocus(titleInputRef.current);
      } else if (errors.categories) {
        scrollTo(basicsRef.current, 'start');
      } else if (errors.description) {
        scrollAndFocus(descriptionInputRef.current);
      } else if (errors.youthMinAgeStr || errors.youthMaxAgeStr) {
        scrollToMessage(basicsRef.current);
      } else if (errors.googleMapsUrl) {
        scrollAndFocus(
          googleMapsInputRef.current,
          locationRef.current,
          'start',
        );
      } else if (errors.durationHours || errors.maxGroupSize) {
        scrollTo(scheduleRef.current, 'start');
      } else if (errors.sessionTimes) {
        scrollToMessage(scheduleRef.current);
      } else if (errors.priceStr) {
        scrollAndFocus(priceInputRef.current);
      } else if (errors.pricingOptions) {
        scrollToMessage(pricingRef.current);
      } else if (errors.promptPayQr) {
        scrollToMessage(promptPayRef.current);
      }
    };

    setActiveStep(step);
    setTimeout(focusAndScroll, 0);
  };

  const handleStepChange = (nextStep: WizardStep) => {
    setActiveStep(nextStep);
    scrollAreaRef.current?.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const persistListing = async (
    values: ListingWizardValues,
    targetStatus: ListingStatus,
  ) => {
    const history = getSessionHistory();
    const dbInput = {
      ownerId: userId,
      ...buildWizardSubmissionInput(values, targetStatus, activeStudio),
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
    // Only the row on a new Listing fills in the title, so only there does the title alone count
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
      // The Host can come back before the form closes: an old redirect must not wait for them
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
    // The page closes now, so the message under the uploader is gone. The next screen says it is saved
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
    const to = offerNext ? '/host/import-next' : (redirectPath ?? '/host');
    const state =
      justOnboarded && (offerNext || !redirectPath)
        ? { justOnboarded: true }
        : null;
    // A second update of a Listing adds nothing twice, so only a new one stays locked
    if (!isEditMode) {
      leaveRef.current = () => navigate(to, { state, replace: true });
    }
    // Replaced for the next screen, so Back cannot open the saved form again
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
      // Header Back stays free as a way out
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
    // An open QR dialog holds the values from before this file
    setPendingQrChange(null);
    return startUpload();
  };

  // Every save goes through here. A different QR on a Published Paid Listing waits for the Host to confirm
  const confirmOrSave = (
    values: ListingWizardValues,
    targetStatus: ListingStatus,
    qrConfirmed = false,
  ) => {
    // An upload can start during validation or under the dialog: saving now would leave the new file out
    if (runningRef.current > 0) {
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
  // Gone again when the Host removes every imported date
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
      // The swapped-out workshop is not used, even where a date or title matches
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

  const noteRemovedTimes = (keys: string[]) => {
    noteRemovedSessionTimes(keys);
    // A removed date is no longer that import's, even if a later one adds the same time
    importsRef.current = importsRef.current.map((imported) => ({
      ...imported,
      added: imported.added.filter(
        ({ date, time }) => !keys.includes(`${date}|${time}`),
      ),
    }));
  };

  // Covers the click itself: the page flag is set only after the async validation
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

  const hasFieldError = (name: keyof ListingWizardValues) =>
    (fieldMeta[name]?.errors.length ?? 0) > 0;

  const stepErrors: Record<WizardStep, boolean> = {
    1:
      hasFieldError('images') ||
      hasFieldError('title') ||
      hasFieldError('categories') ||
      hasFieldError('description') ||
      hasFieldError('youthMinAgeStr') ||
      hasFieldError('youthMaxAgeStr') ||
      hasFieldError('googleMapsUrl'),
    2:
      hasFieldError('durationHours') ||
      hasFieldError('maxGroupSize') ||
      hasFieldError('sessionTimes') ||
      hasFieldError('priceStr') ||
      hasFieldError('pricingOptions'),
    3: hasFieldError('promptPayQr'),
  };

  const bookedCountsBySessionTime = useMemo(
    () => getBookedCountsBySessionTime(existingListing?.sessions),
    [existingListing?.sessions],
  );

  // Not memoised: a Session can start while the form is open
  const maxBookedSeats = getMaxBookedSeats(
    existingListing?.sessions,
    existingListing?.status,
  );
  const lockedSessionKeys = getStartedSessionKeys(loadedListing);

  usePageTitle(
    isEditMode && !loadingInitial && !existingListing?.isHostCreated
      ? t('host:workshopNotFound')
      : t(isEditMode ? 'header.edit' : 'header.new'),
  );

  if (studioGate === 'onboard') {
    return <Navigate to="/onboarding/host" replace />;
  }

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

  return (
    <>
      {loadingInitial && <LoadingScreen message={t('form.loading')} />}
      {/* Hidden, not unmounted, while loading: a form.Field drops its error when it unmounts */}
      <div
        hidden={loadingInitial}
        className="flex min-h-0 flex-1 flex-col bg-background"
      >
        <ListingFormHeader
          isEditMode={isEditMode}
          listingStatus={existingListing?.status}
          activeStep={activeStep}
          stepErrors={stepErrors}
          onStepChange={handleStepChange}
          onBack={goToStudio}
          isSaving={isSavingHere || formSubmitting}
        />

        <div
          ref={scrollAreaRef}
          role="region"
          aria-label={t('form.scrollArea')}
          // A keyboard User can scroll a step that has nothing to focus in view
          tabIndex={0}
          // relative keeps the sr-only labels from making the app shell scrollable
          className="relative flex-1 overflow-y-auto px-5 pb-8 pt-5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
        >
          {/* All 3 steps stay mounted and are hidden via CSS so form.Field preserves values and errors */}
          <div
            hidden={activeStep !== 1}
            aria-hidden={activeStep !== 1}
            className="space-y-6"
          >
            {!isEditMode && (
              <>
                <ScheduleImportRow
                  approved={studioVerificationStatus === 'approved'}
                  ready={!loadingInitial}
                  imported={importedRows}
                  getTitle={() => {
                    // An unchanged title from the schedule is not one the Host typed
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
              </>
            )}
            <ListingPhotosSection
              sectionRef={photosRef}
              form={form}
              onUploadStart={startFileUpload}
              isSaving={isSubmitting || formSubmitting}
            />
            <div className="h-px bg-border/70" />
            <ListingVideoSection sectionRef={videoRef} form={form} />
            <div className="h-px bg-border/70" />
            <ListingBasicsSection
              sectionRef={basicsRef}
              titleInputRef={titleInputRef}
              descriptionInputRef={descriptionInputRef}
              form={form}
              activeStudio={activeStudio}
              importedTitle={
                workshopImport?.fromSchedule ? workshopImport.title : undefined
              }
              afterCategories={
                importedRows.length > 0 && (
                  <ImportedDates
                    rows={importedRows}
                    onOpen={() => handleStepChange(2)}
                  />
                )
              }
            />
            <div className="h-px bg-border/70" />
            <ListingLocationSection
              sectionRef={locationRef}
              googleMapsInputRef={googleMapsInputRef}
              form={form}
              activeStudio={activeStudio}
            />
          </div>

          <div
            hidden={activeStep !== 2}
            aria-hidden={activeStep !== 2}
            className="space-y-6"
          >
            <ListingScheduleSection
              sectionRef={scheduleRef}
              form={form}
              bookedCountsBySessionTime={bookedCountsBySessionTime}
              maxBookedSeats={maxBookedSeats}
              lockedSessionKeys={lockedSessionKeys}
              refusePassedTimes={loadedListing?.status === 'published'}
              onRemoveTimes={noteRemovedTimes}
              onImported={noteImported}
              isEditMode={isEditMode}
              upcomingSessionRequired={needsUpcomingSession(loadedListing)}
              studioVerificationStatus={studioVerificationStatus}
            />
            <div className="h-px bg-border/70" />
            <ListingPricingSection
              sectionRef={pricingRef}
              priceInputRef={priceInputRef}
              form={form}
              studioVerificationStatus={studioVerificationStatus}
              isPublished={
                isEditMode && existingListing?.status === 'published'
              }
              isSubmitting={isSubmitting || formSubmitting}
              isUploading={isUploading}
              onSaveDraftAndVerify={handleSaveDraftAndVerify}
            />
          </div>

          <div
            hidden={activeStep !== 3}
            aria-hidden={activeStep !== 3}
            className="space-y-6"
          >
            <ListingPromptPaySection
              sectionRef={promptPayRef}
              lockedSessionKeys={lockedSessionKeys}
              form={form}
              activeStudio={activeStudio}
              onUploadStart={startFileUpload}
              isSaving={isSubmitting || formSubmitting}
            />
          </div>
        </div>

        <ListingFormFooter
          activeStep={activeStep}
          onStepChange={handleStepChange}
          paidPublishBlocked={paidPublishBlocked}
          studioVerificationStatus={studioVerificationStatus}
          submitError={submitError}
          errorCount={errorCount}
          isEditMode={isEditMode}
          listingStatus={existingListing?.status}
          isSubmitting={isSubmitting || formSubmitting}
          isUploading={isUploading}
          saveChangesRef={saveChangesRef}
          onSubmit={handleSubmit}
        />
      </div>
      {pendingQrChange && (
        <ConfirmQrChangeModal
          savedQr={pendingQrChange.savedQr}
          nextQr={pendingQrChange.nextQr}
          returnFocusRef={saveChangesRef}
          onCancel={() => {
            afterSaveRedirectRef.current = null;
            setPendingQrChange(null);
          }}
          onConfirm={() => {
            const { values, targetStatus } = pendingQrChange;
            setPendingQrChange(null);
            // A time can pass under the dialog: validating again shows it on the field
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
