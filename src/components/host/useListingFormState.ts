import { useEffect, useMemo, useState } from 'react';
import type { StudioRow } from '../../lib/supabase';
import { PRESET_COVER_PHOTOS } from '../../data/listings';
import { findPresetNeighborhood } from '../../utils/neighborhoods';
import {
  DEFAULT_GOOD_TO_KNOW,
  DEFAULT_INCLUDED,
  DEFAULT_STEPS,
  buildDefaultSessionTimes,
  extractEditableSessionTimes,
  resolveInitialCancellationPolicy,
  type FormErrors,
  type resolveListingFormDefaults,
} from '../../utils/listingForm';
import type {
  CancellationPolicy,
  Listing,
  ListingAboutStep,
  ListingCategory,
  ListingImage,
  PromptPayQrConfig,
} from '../../types';

interface UseListingFormStateArgs {
  existingListing: Listing | undefined;
  isEditMode: boolean;
  activeStudio: StudioRow | null | undefined;
  defaults: ReturnType<typeof resolveListingFormDefaults>;
  setSubmitError: (value: string | null) => void;
}

export function useListingFormState({
  existingListing,
  isEditMode,
  activeStudio,
  defaults,
  setSubmitError,
}: UseListingFormStateArgs) {
  const {
    defaultStudioName,
    defaultHostBio,
    defaultCategory,
    defaultCustomCategoryLabel,
    defaultNeighborhood,
  } = defaults;

  const initialNeighborhoodRaw =
    existingListing?.neighborhood ?? defaultNeighborhood;
  const initialMatchedPreset = findPresetNeighborhood(initialNeighborhoodRaw);
  const initialIsOther = !initialMatchedPreset;
  const initialNeighborhood = initialMatchedPreset
    ? initialMatchedPreset.name
    : initialNeighborhoodRaw;

  const defaultCoverImage = useMemo<ListingImage>(() => {
    const first = PRESET_COVER_PHOTOS[0];
    return first
      ? { url: first.url, alt: first.alt, caption: first.caption }
      : { url: '', alt: 'Workshop cover' };
  }, []);

  const [images, setImages] = useState<ListingImage[]>(() =>
    existingListing
      ? existingListing.images.slice(0, 3)
      : defaultCoverImage.url
        ? [defaultCoverImage]
        : [],
  );
  const [title, setTitle] = useState(existingListing?.title ?? '');
  const [category, setCategory] = useState<ListingCategory>(
    existingListing?.category ?? defaultCategory,
  );
  const [customCategoryLabel, setCustomCategoryLabel] = useState<string>(
    existingListing
      ? existingListing.category === 'Other'
        ? (existingListing.customCategoryLabel ?? '')
        : ''
      : defaultCustomCategoryLabel,
  );
  const [hostName, setHostName] = useState(
    existingListing?.hostName ?? defaultStudioName,
  );
  const [hostBio, setHostBio] = useState(
    existingListing?.hostBio ?? defaultHostBio,
  );
  const [tagline, setTagline] = useState(existingListing?.tagline ?? '');
  const [level, setLevel] = useState(
    existingListing?.level ?? 'Beginner friendly',
  );
  const [neighborhood, setNeighborhood] = useState(initialNeighborhood);
  const [isOtherNeighborhood, setIsOtherNeighborhood] =
    useState(initialIsOther);
  const [customNeighborhood, setCustomNeighborhood] = useState(
    initialIsOther ? initialNeighborhood : '',
  );
  const [meetingPoint, setMeetingPoint] = useState(
    existingListing?.meetingPoint ?? '',
  );
  const [meetingNote, setMeetingNote] = useState(
    existingListing?.meetingNote ?? '',
  );
  const [priceStr, setPriceStr] = useState(
    String(existingListing?.price ?? 850),
  );
  const [youthAllowed, setYouthAllowed] = useState(
    existingListing?.youthAllowed ?? true,
  );
  const [durationHours, setDurationHours] = useState(
    existingListing?.durationHours ?? 2,
  );
  const [maxGroupSize, setMaxGroupSize] = useState(
    existingListing?.maxGroupSize ?? 8,
  );
  const [cancellationPolicy, setCancellationPolicy] =
    useState<CancellationPolicy>(() =>
      resolveInitialCancellationPolicy(existingListing),
    );
  const [sessionTimes, setSessionTimes] = useState<Record<string, string[]>>(
    () =>
      existingListing
        ? extractEditableSessionTimes(existingListing)
        : buildDefaultSessionTimes(),
  );
  const [promptPayQr, setPromptPayQr] = useState<PromptPayQrConfig | null>(() =>
    existingListing?.promptPayQr ? { ...existingListing.promptPayQr } : null,
  );

  const [showKnowDetails, setShowKnowDetails] = useState(isEditMode);
  const [steps, setSteps] = useState<ListingAboutStep[]>(() =>
    existingListing?.about.steps?.length
      ? existingListing.about.steps.map((s) => ({ ...s }))
      : DEFAULT_STEPS.map((s) => ({ ...s })),
  );
  const [included, setIncluded] = useState<string[]>(() =>
    existingListing?.about.included?.length
      ? [...existingListing.about.included]
      : [...DEFAULT_INCLUDED],
  );
  const [takeHome, setTakeHome] = useState(
    existingListing?.about.takeHome ??
      'Your finished piece & printed studio guide',
  );
  const [goodToKnow, setGoodToKnow] = useState<string[]>(() =>
    existingListing?.about.goodToKnow?.length
      ? [...existingListing.about.goodToKnow]
      : [...DEFAULT_GOOD_TO_KNOW],
  );

  const [errors, setErrors] = useState<FormErrors>({});

  useEffect(() => {
    if (!isEditMode && activeStudio) {
      setHostName((prev) =>
        prev === 'Panisara Studio' || !prev.trim() ? activeStudio.name : prev,
      );
      setHostBio((prev) => (prev ? prev : activeStudio.bio || ''));
    }
  }, [isEditMode, activeStudio]);

  useEffect(() => {
    if (isEditMode && existingListing) {
      setImages(existingListing.images.slice(0, 3));
      setTitle(existingListing.title);
      setCategory(existingListing.category);
      setCustomCategoryLabel(
        existingListing.category === 'Other'
          ? (existingListing.customCategoryLabel ?? '')
          : '',
      );
      setHostName(existingListing.hostName);
      setHostBio(existingListing.hostBio ?? '');
      setTagline(existingListing.tagline);
      setLevel(existingListing.level ?? 'Beginner friendly');
      const matchedPreset = findPresetNeighborhood(
        existingListing.neighborhood,
      );
      const nextIsOther = !matchedPreset;
      setNeighborhood(
        matchedPreset ? matchedPreset.name : existingListing.neighborhood,
      );
      setIsOtherNeighborhood(nextIsOther);
      setCustomNeighborhood(nextIsOther ? existingListing.neighborhood : '');
      setMeetingPoint(existingListing.meetingPoint);
      setMeetingNote(existingListing.meetingNote ?? '');
      setPriceStr(String(existingListing.price));
      setYouthAllowed(existingListing.youthAllowed);
      setDurationHours(existingListing.durationHours);
      setMaxGroupSize(existingListing.maxGroupSize);
      setCancellationPolicy(resolveInitialCancellationPolicy(existingListing));
      setSessionTimes(extractEditableSessionTimes(existingListing));
      setPromptPayQr(
        existingListing.promptPayQr ? { ...existingListing.promptPayQr } : null,
      );
      setSteps(
        existingListing.about.steps?.length
          ? existingListing.about.steps.map((s) => ({ ...s }))
          : DEFAULT_STEPS.map((s) => ({ ...s })),
      );
      setIncluded(
        existingListing.about.included?.length
          ? [...existingListing.about.included]
          : [...DEFAULT_INCLUDED],
      );
      setTakeHome(existingListing.about.takeHome ?? '');
      setGoodToKnow(
        existingListing.about.goodToKnow?.length
          ? [...existingListing.about.goodToKnow]
          : [...DEFAULT_GOOD_TO_KNOW],
      );
      setErrors({});
      setSubmitError(null);
    }
  }, [isEditMode, existingListing, setSubmitError]);

  return {
    images,
    setImages,
    title,
    setTitle,
    category,
    setCategory,
    customCategoryLabel,
    setCustomCategoryLabel,
    hostName,
    setHostName,
    hostBio,
    setHostBio,
    tagline,
    setTagline,
    level,
    setLevel,
    neighborhood,
    setNeighborhood,
    isOtherNeighborhood,
    setIsOtherNeighborhood,
    customNeighborhood,
    setCustomNeighborhood,
    meetingPoint,
    setMeetingPoint,
    meetingNote,
    setMeetingNote,
    priceStr,
    setPriceStr,
    youthAllowed,
    setYouthAllowed,
    durationHours,
    setDurationHours,
    maxGroupSize,
    setMaxGroupSize,
    cancellationPolicy,
    setCancellationPolicy,
    sessionTimes,
    setSessionTimes,
    promptPayQr,
    setPromptPayQr,
    showKnowDetails,
    setShowKnowDetails,
    steps,
    setSteps,
    included,
    setIncluded,
    takeHome,
    setTakeHome,
    goodToKnow,
    setGoodToKnow,
    errors,
    setErrors,
  };
}

export type ListingFormState = ReturnType<typeof useListingFormState>;
