import type { Session, User } from '@supabase/supabase-js';
import type { ProfileRow, StudioRow } from '../lib/supabase';
import type {
  ProfileDbPatch,
  StudioDbUpsertInput,
} from '../services/accountService';
import { createContext, useContext } from 'react';

export interface AuthContextValue {
  isSupabaseConfigured: boolean;
  authLoading: boolean;
  forcedSignOutCount: number;
  session: Session | null;
  user: User | null;
  dbProfile: ProfileRow | null;
  dbStudio: StudioRow | null;
  applySignedInSession: (session: Session) => Promise<void>;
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
