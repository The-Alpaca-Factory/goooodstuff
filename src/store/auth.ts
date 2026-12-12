import type { Session, User } from '@supabase/supabase-js';
import type { ProfileRow, StudioRow } from '../lib/supabase';
import { createContext, useContext } from 'react';

export interface ProfileDbPatch {
  display_name?: string;
  contact_phone_or_line?: string | null;
  interests?: string[];
  custom_categories?: string[];
  favorite_neighborhoods?: string[];
  onboarding_completed?: boolean;
}
export interface StudioDbUpsertInput {
  name: string;
  bio?: string;
  primary_neighborhood: string;
  default_meeting_point?: string;
  teaching_categories: string[];
  custom_categories: string[];
}
export interface AuthContextValue {
  isSupabaseConfigured: boolean;
  authLoading: boolean;
  forcedSignOutCount: number;
  session: Session | null;
  user: User | null;
  dbProfile: ProfileRow | null;
  dbStudio: StudioRow | null;
  sendEmailOtp: (
    email: string,
    redirectPath?: string | null,
  ) => Promise<{ error: string | null }>;
  verifyEmailOtp: (
    email: string,
    token: string,
  ) => Promise<{ error: string | null }>;
  signInWithPassword: (
    email: string,
    password: string,
  ) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  sendPasswordResetEmail: (
    email: string,
    redirectPath?: string | null,
  ) => Promise<{ error: string | null }>;
  signInWithGoogle: (
    redirectPath?: string | null,
  ) => Promise<{ error: string | null }>;
  signOutAuth: () => Promise<void>;
  refreshProfileAndStudio: () => Promise<void>;
  saveProfileToDb: (patch: ProfileDbPatch) => Promise<{ error: string | null }>;
  saveStudioToDb: (
    input: StudioDbUpsertInput,
  ) => Promise<{ error: string | null }>;
}
export const AuthContext = createContext<AuthContextValue | null>(null);
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
