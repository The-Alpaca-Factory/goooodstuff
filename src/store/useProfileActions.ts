import { useCallback } from 'react';
import type { StudioRow } from '../lib/supabase';
import { updateStudioProfile as updateStudioProfileService } from '../services/studioService';
import type {
  HostOnboardingInput,
  SignUpOnboardingInput,
  SubmitStudioVerificationInput,
  UserProfile,
  UserRole,
} from '../types';
import {
  applyStudioProfileUpdateToUserProfile,
  getSafeGoogleMapsUrl,
  type NormalizedStudioProfileInput,
} from '../utils/studioProfile';
import { formatStudioAddress } from '../utils/studioAddress';
import { sanitizePromptPayQr } from './savedItems';
import { useAuth, type ProfileDbPatch } from './auth';
import { DEFAULT_PROFILE, sanitizeCustomCategories } from './persistedState';
import { buildContactSync } from './profileOnboarding';
import { buildLocalVerificationProfilePatch } from '../utils/studioVerification';
import type { SetPersistedState, StoreActionRefs } from './storeActionDeps';
import { useToastActions } from './toast';

interface Params extends Pick<StoreActionRefs, 'stateRef'> {
  setState: SetPersistedState;
}

export function useProfileActions({ setState, stateRef }: Params) {
  const {
    isSupabaseConfigured,
    user,
    saveProfileToDb,
    saveStudioToDb,
    refreshProfileAndStudio,
    signOutAuth,
  } = useAuth();
  const { showToast, clearToast } = useToastActions();

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));

      if (isSupabaseConfigured && user) {
        const dbPatch: ProfileDbPatch = {};
        if (patch.name !== undefined) {
          dbPatch.display_name = patch.name.trim();
        }
        if (patch.contact !== undefined) {
          dbPatch.contact_phone_or_line = patch.contact.trim() || null;
        }
        if (patch.interests !== undefined) {
          dbPatch.interests = patch.interests;
        }
        if ('customCategories' in patch) {
          dbPatch.custom_categories = patch.customCategories ?? [];
        }
        if (patch.savedAreas !== undefined) {
          dbPatch.favorite_neighborhoods = patch.savedAreas;
        }
        if (patch.onboardingCompleted !== undefined) {
          dbPatch.onboarding_completed = patch.onboardingCompleted;
        }
        if (Object.keys(dbPatch).length > 0) {
          void saveProfileToDb(dbPatch).then(({ error }) => {
            if (error) {
              showToast('Could not sync profile changes — please retry');
            }
          });
        }
      }
    },
    [isSupabaseConfigured, user, saveProfileToDb, showToast, setState],
  );

  const completeSignUpOnboarding = useCallback(
    (input: SignUpOnboardingInput) => {
      const prevProfile = stateRef.current.profile;
      const cleanName =
        input.name.trim() || prevProfile.name || DEFAULT_PROFILE.name;
      const cleanEmail = input.email?.trim() || '';
      const cleanContact = input.contact?.trim() || '';
      const role: UserRole = input.role === 'host' ? 'host' : 'guest';
      const tagline =
        role === 'host'
          ? 'Bangkok · Workshop host'
          : 'Bangkok · Curious explorer';
      const interests = Array.from(new Set(input.interests));
      const customCategories = sanitizeCustomCategories(input.customCategories);
      const savedAreas = Array.from(
        new Set(input.savedAreas.map((a) => a.trim()).filter(Boolean)),
      );
      const contactSync = buildContactSync(cleanContact || cleanEmail);
      const emailPatch: Partial<UserProfile> = cleanEmail
        ? { email: cleanEmail }
        : {};

      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...contactSync,
          ...emailPatch,
          name: cleanName,
          tagline,
          role,
          interests,
          customCategories,
          savedAreas,
          isAuthenticated: isSupabaseConfigured ? Boolean(user) : true,
          onboardingCompleted: true,
        },
      }));

      if (isSupabaseConfigured && user) {
        const dbPatch: ProfileDbPatch = {
          display_name: cleanName,
          interests,
          custom_categories: customCategories ?? [],
          favorite_neighborhoods: savedAreas,
          onboarding_completed: true,
        };
        if (cleanContact) {
          dbPatch.contact_phone_or_line = cleanContact;
        }
        void saveProfileToDb(dbPatch).then(({ error }) => {
          if (error) {
            showToast('Could not save onboarding profile to Supabase');
          }
        });
      }

      const firstName = cleanName.split(/\s+/)[0] || cleanName;
      showToast(`Welcome to GOOOODSTUFF, ${firstName}!`);
    },
    [
      isSupabaseConfigured,
      user,
      saveProfileToDb,
      showToast,
      setState,
      stateRef,
    ],
  );

  const completeHostOnboarding = useCallback(
    (input: HostOnboardingInput) => {
      const prevProfile = stateRef.current.profile;
      const cleanName =
        input.name.trim() || prevProfile.name || DEFAULT_PROFILE.name;
      const cleanEmail = input.email?.trim() || '';
      const cleanContact = input.contact?.trim() || '';
      const cleanStudioName =
        input.studioName.trim() || `${cleanName}'s Studio`;
      const cleanHostBio = input.hostBio?.trim() || undefined;
      const cleanPrimaryArea = input.primaryArea.trim() || 'Ari';
      const cleanStudioAddress = input.studioAddress
        ? {
            line1: input.studioAddress.line1.trim(),
            ...(input.studioAddress.line2?.trim()
              ? { line2: input.studioAddress.line2.trim() }
              : {}),
            city: input.studioAddress.city.trim(),
            postalCode: input.studioAddress.postalCode.trim(),
          }
        : undefined;
      const cleanDefaultMeetingPoint =
        input.defaultMeetingPoint?.trim() ||
        (cleanStudioAddress ? formatStudioAddress(cleanStudioAddress) : '') ||
        undefined;
      const teachingCategories = Array.from(new Set(input.teachingCategories));
      const customCategories = sanitizeCustomCategories(input.customCategories);
      const contactSync = buildContactSync(cleanContact || cleanEmail);
      const emailPatch: Partial<UserProfile> = cleanEmail
        ? { email: cleanEmail }
        : {};

      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...contactSync,
          ...emailPatch,
          name: cleanName,
          role: 'host',
          studioName: cleanStudioName,
          ...(cleanStudioAddress ? { studioAddress: cleanStudioAddress } : {}),
          ...(cleanHostBio !== undefined
            ? { hostBio: cleanHostBio }
            : prev.profile.hostBio
              ? { hostBio: prev.profile.hostBio }
              : {}),
          ...(cleanDefaultMeetingPoint
            ? { defaultMeetingPoint: cleanDefaultMeetingPoint }
            : {}),
          studioVerificationStatus:
            prev.profile.studioVerificationStatus ?? 'unverified',
          savedAreas: [cleanPrimaryArea],
          interests: teachingCategories,
          customCategories,
          tagline: `${cleanStudioName} · Bangkok host`,
          isAuthenticated: isSupabaseConfigured ? Boolean(user) : true,
          onboardingCompleted: true,
        },
      }));

      if (isSupabaseConfigured && user) {
        const dbPatch: ProfileDbPatch = {
          display_name: cleanName,
          interests: teachingCategories,
          custom_categories: customCategories ?? [],
          favorite_neighborhoods: [cleanPrimaryArea],
          onboarding_completed: true,
        };
        if (cleanContact) {
          dbPatch.contact_phone_or_line = cleanContact;
        }
        void saveProfileToDb(dbPatch);
        void saveStudioToDb({
          name: cleanStudioName,
          ...(cleanHostBio !== undefined ? { bio: cleanHostBio } : {}),
          primary_neighborhood: cleanPrimaryArea,
          default_meeting_point: cleanDefaultMeetingPoint ?? '',
          teaching_categories: teachingCategories,
          custom_categories: customCategories ?? [],
        });
      }

      clearToast();
    },
    [
      isSupabaseConfigured,
      user,
      saveProfileToDb,
      saveStudioToDb,
      clearToast,
      setState,
      stateRef,
    ],
  );

  const updateStudioProfile = useCallback(
    async (
      input: NormalizedStudioProfileInput,
    ): Promise<{ studio: StudioRow | null; error: string | null }> => {
      const cleanName = input.name.trim();
      if (!cleanName) {
        return { studio: null, error: 'Studio name is required.' };
      }

      const normalized: NormalizedStudioProfileInput = {
        name: cleanName,
        bio: input.bio.trim(),
        primaryNeighborhood: input.primaryNeighborhood.trim() || 'Ari',
        defaultMeetingPoint: input.defaultMeetingPoint.trim(),
        defaultGoogleMapsUrl: getSafeGoogleMapsUrl(input.defaultGoogleMapsUrl),
        defaultMeetingNote: input.defaultMeetingNote.trim(),
        defaultPromptPayQr:
          sanitizePromptPayQr(input.defaultPromptPayQr) ?? null,
        hostContact: input.hostContact?.trim() || null,
        teachingCategories: Array.from(new Set(input.teachingCategories)),
        customCategories:
          sanitizeCustomCategories(input.customCategories) ?? [],
      };

      if (isSupabaseConfigured) {
        if (!user) {
          return {
            studio: null,
            error: 'Please sign in to update your Studio profile.',
          };
        }

        const res = await updateStudioProfileService({
          name: normalized.name,
          bio: normalized.bio,
          primaryNeighborhood: normalized.primaryNeighborhood,
          defaultMeetingPoint: normalized.defaultMeetingPoint,
          defaultGoogleMapsUrl: normalized.defaultGoogleMapsUrl,
          defaultMeetingNote: normalized.defaultMeetingNote,
          defaultPromptPayQr: normalized.defaultPromptPayQr,
          hostContact: normalized.hostContact,
          teachingCategories: normalized.teachingCategories,
          customCategories: normalized.customCategories,
        });

        if (res.error || !res.studio) {
          return {
            studio: null,
            error: res.error ?? 'Could not update your Studio profile.',
          };
        }

        const syncedNormalized: NormalizedStudioProfileInput = {
          ...normalized,
          defaultPromptPayQr: res.studio.default_promptpay_qr_url?.trim()
            ? {
                qrImageUrl: res.studio.default_promptpay_qr_url.trim(),
                ...(res.studio.default_promptpay_account_name?.trim()
                  ? {
                      accountName:
                        res.studio.default_promptpay_account_name.trim(),
                    }
                  : {}),
                ...(res.studio.default_promptpay_id?.trim()
                  ? { promptPayId: res.studio.default_promptpay_id.trim() }
                  : {}),
              }
            : null,
        };

        await refreshProfileAndStudio();
        setState((prev) => ({
          ...prev,
          profile: applyStudioProfileUpdateToUserProfile(
            prev.profile,
            syncedNormalized,
          ),
        }));
        showToast('Studio profile saved');
        return { studio: res.studio, error: null };
      }

      setState((prev) => ({
        ...prev,
        profile: applyStudioProfileUpdateToUserProfile(
          prev.profile,
          normalized,
        ),
      }));
      showToast('Studio profile saved');
      return { studio: null, error: null };
    },
    [isSupabaseConfigured, user, refreshProfileAndStudio, setState, showToast],
  );

  const submitStudioVerification = useCallback(
    (input: SubmitStudioVerificationInput): { error: string | null } => {
      const result = buildLocalVerificationProfilePatch(
        stateRef.current.profile,
        input,
      );
      if (result.error !== null) {
        return { error: result.error };
      }

      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...result.patch,
        },
      }));

      return { error: null };
    },
    [setState, stateRef],
  );

  const loginUser = useCallback(
    (contact?: string) => {
      const cleanContact = contact?.trim() || '';

      if (!cleanContact) {
        setState((prev) => ({
          ...prev,
          profile: {
            ...DEFAULT_PROFILE,
            contact: DEFAULT_PROFILE.email,
            interests: [...DEFAULT_PROFILE.interests],
            customCategories: undefined,
            savedAreas: [...DEFAULT_PROFILE.savedAreas],
            isAuthenticated: true,
            onboardingCompleted: true,
          },
        }));
        showToast(`Welcome back, ${DEFAULT_PROFILE.name}!`);
        return;
      }

      const currentProfile = stateRef.current.profile;
      const contactPatch = buildContactSync(cleanContact);
      const displayName = currentProfile.name.trim() || DEFAULT_PROFILE.name;

      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...contactPatch,
          isAuthenticated: true,
          onboardingCompleted: true,
        },
      }));

      showToast(`Welcome back, ${displayName}!`);
    },
    [showToast, setState, stateRef],
  );

  const signOut = useCallback(() => {
    if (isSupabaseConfigured && user) {
      void signOutAuth();
    }
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        id: undefined,
        isAdmin: false,
        studioId: undefined,
        studioVerificationStatus: undefined,
        studioVerificationLink: undefined,
        studioVerificationNote: undefined,
        studioRejectionNote: undefined,
        ...(isSupabaseConfigured ? { hostContact: undefined } : {}),
        isAuthenticated: false,
        onboardingCompleted: false,
      },
    }));
    showToast('Signed out');
  }, [isSupabaseConfigured, user, signOutAuth, showToast, setState]);

  return {
    updateProfile,
    updateStudioProfile,
    completeSignUpOnboarding,
    completeHostOnboarding,
    submitStudioVerification,
    loginUser,
    signOut,
  };
}
