import { useCallback, useRef } from 'react';
import i18n from '../i18n/i18n';
import type { StudioRow } from '../lib/supabase';
import { updateStudioProfile as updateStudioProfileService } from '../services/studioService';
import type {
  SignUpOnboardingInput,
  UserProfile,
  UserRole,
} from '../../shared/types';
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
  const { user, offlineUserId, signOutAuth } = useAuthSession();
  const { saveProfileToDb, refreshProfileAndStudio } = useAccount();
  const { showToast } = useToastActions();
  // Callbacks held across an await still see who is signed in now
  const userIdRef = useRef<string | null>(null);
  userIdRef.current = user?.id ?? null;

  const updateProfile = useCallback(
    (patch: Partial<UserProfile>) => {
      if (user && userIdRef.current !== user.id) return;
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
        if ('contact' in patch) {
          dbPatch.contact_phone_or_line = patch.contact?.trim() || null;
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
              showToast(i18n.t('common:syncFailed'));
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
            showToast(i18n.t('common:onboardingSaveFailed'));
          }
        });
      }

      const firstName = cleanName.split(/\s+/)[0] || cleanName;
      showToast(i18n.t('common:welcomeName', { name: firstName }));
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
        photoUrl: input.photoUrl?.trim() || null,
        name: cleanName,
        bio: input.bio.trim(),
        address: (input.address ?? input.defaultMeetingPoint ?? '').trim(),
        primaryNeighborhood: input.primaryNeighborhood.trim() || 'Bangkok',
        lineOfficialAccount:
          (input.lineOfficialAccount !== undefined
            ? input.lineOfficialAccount
            : input.hostContact
          )?.trim() || null,
        socialLinks: Array.isArray(input.socialLinks)
          ? input.socialLinks.map((link) => link.trim()).filter(Boolean)
          : [],
        teachingCategories: Array.from(new Set(input.teachingCategories)),
        hosts: Array.isArray(input.hosts) ? input.hosts : [],
        ...(input.defaultGoogleMapsUrl !== undefined
          ? {
              defaultGoogleMapsUrl: getSafeGoogleMapsUrl(
                input.defaultGoogleMapsUrl,
              ),
            }
          : {}),
        ...(input.defaultMeetingNote !== undefined
          ? { defaultMeetingNote: input.defaultMeetingNote.trim() }
          : {}),
        ...(input.customCategories !== undefined
          ? {
              customCategories:
                sanitizeCustomCategories(input.customCategories) ?? [],
            }
          : {}),
      };

      if (!user) {
        return {
          studio: null,
          error: 'Please sign in to update your Studio profile.',
        };
      }

      const res = await updateStudioProfileService(user.id, {
        photoUrl: normalized.photoUrl,
        name: normalized.name,
        bio: normalized.bio,
        address: normalized.address,
        primaryNeighborhood: normalized.primaryNeighborhood,
        lineOfficialAccount: normalized.lineOfficialAccount,
        socialLinks: normalized.socialLinks,
        teachingCategories: normalized.teachingCategories,
        hosts: normalized.hosts,
        ...(normalized.defaultGoogleMapsUrl !== undefined
          ? { defaultGoogleMapsUrl: normalized.defaultGoogleMapsUrl }
          : {}),
        ...(normalized.defaultMeetingNote !== undefined
          ? { defaultMeetingNote: normalized.defaultMeetingNote }
          : {}),
        ...(normalized.customCategories !== undefined
          ? { customCategories: normalized.customCategories }
          : {}),
      });

      if (res.error || !res.studio) {
        return {
          studio: null,
          error: res.error ?? 'Could not update your Studio profile.',
        };
      }

      await refreshProfileAndStudio();
      if (userIdRef.current !== user.id)
        return { studio: res.studio, error: null };
      setState((prev) => ({
        ...prev,
        profile: applyStudioProfileUpdateToUserProfile(
          prev.profile,
          normalized,
        ),
      }));
      showToast(i18n.t('host:studioProfileSaved', 'Studio profile saved'));
      return { studio: res.studio, error: null };
    },
    [user, refreshProfileAndStudio, setState, showToast],
  );

  const signOut = useCallback(
    async (ownerId?: string) => {
      const signedIn = Boolean(user || offlineUserId);
      if (signedIn && (await signOutAuth(ownerId))) return true;
      setState((prev) => ({ ...prev, profile: DEFAULT_PROFILE }));
      showToast(i18n.t('common:signedOut'));
      return false;
    },
    [user, offlineUserId, signOutAuth, showToast, setState],
  );

  return {
    updateProfile,
    updateStudioProfile,
    completeSignUpOnboarding,
    signOut,
  };
}
