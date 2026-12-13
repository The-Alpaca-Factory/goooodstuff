import { useCallback } from 'react';
import type { StudioRow } from '../lib/supabase';
import { updateStudioProfile as updateStudioProfileService } from '../services/studioService';
import type { SignUpOnboardingInput, UserProfile, UserRole } from '../types';
import {
  applyStudioProfileUpdateToUserProfile,
  getSafeGoogleMapsUrl,
  type NormalizedStudioProfileInput,
} from '../utils/studioProfile';
import { useAuthSession, useAccount } from './auth';
import type { ProfileDbPatch } from '../services/accountService';
import { DEFAULT_PROFILE, sanitizeCustomCategories } from './persistedState';
import { buildContactSync } from './profileOnboarding';
import type { SetPersistedState, StoreActionRefs } from './storeActionDeps';
import { useToastActions } from './toast';

interface Params extends Pick<StoreActionRefs, 'stateRef'> {
  setState: SetPersistedState;
}

export function useProfileActions({ setState, stateRef }: Params) {
  const { user, signOutAuth } = useAuthSession();
  const { saveProfileToDb, refreshProfileAndStudio } = useAccount();
  const { showToast } = useToastActions();

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      setState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));

      if (user) {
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
    [user, saveProfileToDb, showToast, setState],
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
          isAuthenticated: Boolean(user),
          onboardingCompleted: true,
        },
      }));

      if (user) {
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
    [user, saveProfileToDb, showToast, setState, stateRef],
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
        hostContact: input.hostContact?.trim() || null,
        teachingCategories: Array.from(new Set(input.teachingCategories)),
        customCategories:
          sanitizeCustomCategories(input.customCategories) ?? [],
      };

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

      await refreshProfileAndStudio();
      setState((prev) => ({
        ...prev,
        profile: applyStudioProfileUpdateToUserProfile(
          prev.profile,
          normalized,
        ),
      }));
      showToast('Studio profile saved');
      return { studio: res.studio, error: null };
    },
    [user, refreshProfileAndStudio, setState, showToast],
  );

  const signOut = useCallback(() => {
    if (user) {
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
        hostContact: undefined,
        isAuthenticated: false,
        onboardingCompleted: false,
      },
    }));
    showToast('Signed out');
  }, [user, signOutAuth, showToast, setState]);

  return {
    updateProfile,
    updateStudioProfile,
    completeSignUpOnboarding,
    signOut,
  };
}
