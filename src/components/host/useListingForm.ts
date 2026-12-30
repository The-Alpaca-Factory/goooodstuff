import { useEffect, useRef, useState } from 'react';
import { useForm } from '@tanstack/react-form';
import type { AnyFormApi } from '@tanstack/react-form';
import type { StudioRow } from '../../lib/supabase';
import {
  buildNewWizardFormValues,
  buildWizardFormValuesFromListing,
  hasStudioDefaultLocation,
  isYouthOptionRequired,
  normalizeListingCategories,
  parseStudioOnlineProfiles,
  validateDraftListing,
  validatePublishListing,
  type ListingValidationContext,
  type ListingWizardErrorField,
  type ListingWizardValues,
} from '../../utils/listingForm';
import { parseStudioHosts } from '../../utils/studioProfile';
import { clearSubmitErrors, toFormErrors } from '../../utils/tanstackForm';
import type { LoadedSession } from '../../services/hostListingsService';
import { extractBangkokDateAndTime } from '../../../shared/data/listings';
import type { Listing, ListingStatus, Session } from '../../../shared/types';
import { hostErrorText } from '../../i18n/hostText';

interface UseListingFormArgs {
  existingListing: Listing | undefined;
  isEditMode: boolean;
  includeHostProfile?: boolean;
  activeStudio: StudioRow | null | undefined;
  validationContext: ListingValidationContext;
  setSubmitError: (value: string | null) => void;
  onSubmit: (
    values: ListingWizardValues,
    targetStatus: ListingStatus,
  ) => unknown;
  onSubmitInvalid: (
    values: ListingWizardValues,
    targetStatus: ListingStatus,
  ) => void;
}

export function useListingForm({
  existingListing,
  isEditMode,
  includeHostProfile = false,
  activeStudio,
  validationContext,
  setSubmitError,
  onSubmit,
  onSubmitInvalid,
}: UseListingFormArgs) {
  // The validator gets no submit meta, so it reads target status and studio context from refs
  const targetStatusRef = useRef<ListingStatus>('paused');
  const validationContextRef =
    useRef<ListingValidationContext>(validationContext);
  validationContextRef.current = validationContext;
  const activeStudioRef = useRef<StudioRow | null | undefined>(activeStudio);
  activeStudioRef.current = activeStudio;

  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState(() =>
    buildNewWizardFormValues(activeStudio),
  );

  // The Listing the form shows. A later read is newer than what the Host sees
  const [loadedListing, setLoadedListing] = useState<Listing>();
  const loadedListingRef = useRef(loadedListing);
  loadedListingRef.current = loadedListing;
  const removedTimesRef = useRef(new Set<string>());
  const unconfirmedRef = useRef<LoadedSession[]>([]);

  const form = useForm({
    defaultValues,
    onSubmitMeta: { targetStatus: 'paused' } as { targetStatus: ListingStatus },
    validators: {
      onSubmit: ({ value }) => {
        const ctx = {
          ...validationContextRef.current,
          savedListing: loadedListingRef.current,
        };
        const errors =
          targetStatusRef.current === 'paused'
            ? validateDraftListing(value, ctx)
            : validatePublishListing(value, ctx);
        return toFormErrors(errors);
      },
    },
    onSubmitInvalid: ({ value, meta }) =>
      onSubmitInvalid(value, meta.targetStatus),
    onSubmit: ({ value, meta }) => onSubmit(value, meta.targetStatus),
  });

  const submitAs = async (targetStatus: ListingStatus) => {
    targetStatusRef.current = targetStatus;
    clearSubmitErrors(form);
    await form.handleSubmit({ targetStatus });
  };

  useEffect(() => {
    if (isEditMode || !activeStudio) return;
    // A field the Host touched is never replaced; untouched Studio-derived fields track the Studio
    const options = { dontUpdateMeta: true, dontValidate: true };
    const dirty = (
      name:
        | 'categories'
        | 'customCategoriesText'
        | 'useStudioLocation'
        | 'googleMapsUrl'
        | 'meetingPoint'
        | 'meetingNote'
        | 'saveLocationAsStudioDefault'
        | 'hostName'
        | 'hostBio'
        | 'hostIds'
        | 'onlineProfiles',
    ) => form.getFieldMeta(name)?.isDirty;

    if (!dirty('hostName')) {
      form.setFieldValue('hostName', activeStudio.name?.trim() ?? '', options);
    }
    if (!dirty('hostBio')) {
      form.setFieldValue('hostBio', activeStudio.bio?.trim() ?? '', options);
    }
    if (!dirty('onlineProfiles')) {
      form.setFieldValue(
        'onlineProfiles',
        parseStudioOnlineProfiles(activeStudio),
        options,
      );
    }
    if (!dirty('hostIds')) {
      const studioHosts = parseStudioHosts(activeStudio.hosts);
      const defaultHostId =
        studioHosts.find((h) => h.isOwner)?.id ?? studioHosts[0]?.id ?? 'owner';
      form.setFieldValue('hostIds', [defaultHostId], options);
    }
    if (!dirty('meetingPoint')) {
      const defaultAddr = activeStudio.default_meeting_point?.trim() ?? '';
      if (defaultAddr) {
        form.setFieldValue('meetingPoint', defaultAddr, options);
      }
    }
    if (!dirty('meetingNote')) {
      const defaultNote = activeStudio.default_meeting_note?.trim() ?? '';
      if (defaultNote) {
        form.setFieldValue('meetingNote', defaultNote, options);
      }
    }

    const studioCategories = normalizeListingCategories(
      activeStudio.teaching_categories,
    );
    if (!dirty('categories')) {
      // Returning hosts skip Step 01 (categories), so inherit all Studio categories
      const categories = includeHostProfile
        ? studioCategories.length === 1
          ? [studioCategories[0]]
          : []
        : studioCategories;
      form.setFieldValue('categories', categories, options);
      if (isYouthOptionRequired(categories)) {
        form.setFieldValue('youthAllowed', true, options);
      }
    }
    if (
      !includeHostProfile &&
      !dirty('customCategoriesText') &&
      studioCategories.length === 0 &&
      activeStudio.custom_categories?.length
    ) {
      form.setFieldValue(
        'customCategoriesText',
        activeStudio.custom_categories.join(', '),
        options,
      );
    }

    const studioHasLoc = hasStudioDefaultLocation(activeStudio);
    if (!dirty('useStudioLocation') && !dirty('googleMapsUrl')) {
      form.setFieldValue('useStudioLocation', studioHasLoc, options);
    }
    if (!dirty('saveLocationAsStudioDefault')) {
      form.setFieldValue('saveLocationAsStudioDefault', !studioHasLoc, options);
    }
  }, [form, isEditMode, activeStudio, includeHostProfile]);

  // Fills once per opened Listing: a later read has a new object but must not replace what the Host typed
  const filledListingId = useRef<string | null>(null);
  const existingListingRef = useRef(existingListing);
  existingListingRef.current = existingListing;
  const existingKey = existingListing
    ? (existingListing.id ?? existingListing.slug)
    : null;
  useEffect(() => {
    const listing = existingListingRef.current;
    if (!isEditMode || !listing) {
      filledListingId.current = null;
      setLoadedListing(undefined);
      return;
    }
    const key = listing.id ?? listing.slug;
    if (filledListingId.current === key) return;
    filledListingId.current = key;
    setLoadedListing(listing);
    removedTimesRef.current = new Set();
    unconfirmedRef.current = [];
    form.reset(
      buildWizardFormValuesFromListing(listing, activeStudioRef.current),
      { keepDefaultValues: true },
    );
    setSubmitError(null);
  }, [form, isEditMode, existingKey, setSubmitError]);

  const noteRemovedSessionTimes = (keys: string[]) => {
    for (const key of keys) removedTimesRef.current.add(key);
  };

  // What a save added is this form's own, so a later save can change or remove it
  const noteNewSessions = (
    inserted: Session[] = [],
    unconfirmed: LoadedSession[] = [],
  ) => {
    if (inserted.length > 0) {
      setLoadedListing(
        (prev) =>
          prev && {
            ...prev,
            sessions: [...(prev.sessions ?? []), ...inserted],
          },
      );
    }
    unconfirmedRef.current.push(...unconfirmed);
    // Kept out of loadedListing, which locks: one that was never inserted must stay removable
    noteRemovedSessionTimes(
      unconfirmed.map(({ startsAt }) => {
        const { dateIso, time } = extractBangkokDateAndTime(startsAt);
        return `${dateIso}|${time}`;
      }),
    );
  };

  // `removed` is what the save was sent: one noted while it ran waits for the next save
  const noteSavedSessions = (
    sessionTimes: ListingWizardValues['sessionTimes'],
    removed: string[] = [],
    inserted: Session[] = [],
  ) => {
    const isSaved = ({ startsAt }: LoadedSession) => {
      const { dateIso, time } = extractBangkokDateAndTime(startsAt);
      return Boolean(sessionTimes[dateIso]?.includes(time));
    };
    setLoadedListing(
      (prev) =>
        prev && {
          ...prev,
          sessions: [...(prev.sessions ?? []).filter(isSaved), ...inserted],
        },
    );
    unconfirmedRef.current = unconfirmedRef.current.filter(isSaved);
    for (const key of removed) removedTimesRef.current.delete(key);
  };

  const getSessionHistory = () => ({
    loadedSessions: loadedListing?.sessions && [
      ...loadedListing.sessions.map(({ id, startsAt }) => ({ id, startsAt })),
      ...unconfirmedRef.current,
    ],
    ...(removedTimesRef.current.size > 0 && {
      removedSessionTimes: [...removedTimesRef.current],
    }),
  });

  return {
    form,
    submitAs,
    loadedListing,
    noteRemovedSessionTimes,
    noteNewSessions,
    noteSavedSessions,
    getSessionHistory,
  };
}

export type ListingFormApi = ReturnType<typeof useListingForm>['form'];

export function clearListingErrors(
  form: AnyFormApi,
  ...names: ListingWizardErrorField[]
): void {
  for (const name of names) {
    if (!form.getFieldMeta(name)?.errorMap.onSubmit) continue;
    form.setFieldMeta(name, (prev) => ({
      ...prev,
      errorMap: { ...prev.errorMap, onSubmit: undefined },
    }));
  }
}

export function fieldError(errors: unknown[]): string | undefined {
  const first = errors[0];
  return typeof first === 'string' ? hostErrorText(first) : undefined;
}
