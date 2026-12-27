import { createContext, useContext, useMemo, type Context } from 'react';
import type { BookingActions } from '../services/bookingActions';
import type { StudioRow } from '../lib/supabase';
import type { NormalizedStudioProfileInput } from '../utils/studioProfile';
import type {
  AnalyticsConsent,
  UserProfile,
  SignUpOnboardingInput,
} from '../../shared/types';

// Actions keep a stable identity so action-only consumers skip state changes
export interface AppActions {
  toggleSave: (slug: string) => void;
  bookingActions: BookingActions;
  updateProfile: (patch: Partial<UserProfile>) => void;
  updateStudioProfile: (
    input: NormalizedStudioProfileInput,
  ) => Promise<{ studio: StudioRow | null; error: string | null }>;
  completeSignUpOnboarding: (input: SignUpOnboardingInput) => void;
  // True when another User than ownerId is signed in, so nothing was signed out
  signOut: (ownerId?: string) => Promise<boolean>;
  setAnalyticsChoice: (accepted: boolean) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
}

export interface SavedSlice {
  savedSlugs: string[];
  isSaved: (slug: string) => boolean;
  // Not 'ready' while the account's list is unread: savedSlugs can then be partial
  savedStatus: 'ready' | 'loading' | 'failed';
  retrySaved: () => void;
}

export interface ProfileSlice {
  profile: UserProfile;
  analyticsConsent: AnalyticsConsent | null;
}

export type AppStoreContextValue = AppActions & SavedSlice & ProfileSlice;

export const AppActionsContext = createContext<AppActions | null>(null);
export const SavedContext = createContext<SavedSlice | null>(null);
export const ProfileContext = createContext<ProfileSlice | null>(null);

function useRequired<T>(ctx: Context<T | null>): T {
  const value = useContext(ctx);
  if (!value) {
    throw new Error('Store hooks must be used within an AppStoreProvider');
  }
  return value;
}

export const useAppActions = () => useRequired(AppActionsContext);
export const useSavedSlice = () => useRequired(SavedContext);
export const useProfileSlice = () => useRequired(ProfileContext);

// Re-renders on any store change; prefer the slice hooks in always-mounted components
export function useAppStore(): AppStoreContextValue {
  const actions = useAppActions();
  const saved = useSavedSlice();
  const profile = useProfileSlice();
  return useMemo(
    () => ({
      ...actions,
      ...saved,
      ...profile,
    }),
    [actions, saved, profile],
  );
}
