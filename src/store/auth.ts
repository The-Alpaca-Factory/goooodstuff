import type { Session, User } from '@supabase/supabase-js';
import type { ProfileRow, StudioRow } from '../lib/supabase';
import type {
  ProfileDbPatch,
  StudioDbUpsertInput,
} from '../services/accountService';
import { createContext, useContext } from 'react';

export interface AuthSessionValue {
  isSupabaseConfigured: boolean;
  authLoading: boolean;
  forcedSignOutCount: number;
  session: Session | null;
  user: User | null;
  signOutAuth: () => Promise<void>;
}

export interface AccountValue {
  dbProfile: ProfileRow | null;
  dbStudio: StudioRow | null;
  refreshProfileAndStudio: () => Promise<void>;
  saveProfileToDb: (patch: ProfileDbPatch) => Promise<{ error: string | null }>;
  saveStudioToDb: (
    input: StudioDbUpsertInput,
  ) => Promise<{ error: string | null }>;
}

export const AuthSessionContext = createContext<AuthSessionValue | null>(null);
export const AccountContext = createContext<AccountValue | null>(null);

export function useAuthSession(): AuthSessionValue {
  const ctx = useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error('useAuthSession must be used within an AuthProvider');
  }
  return ctx;
}

export function useAccount(): AccountValue {
  const ctx = useContext(AccountContext);
  if (!ctx) {
    throw new Error('useAccount must be used within an AuthProvider');
  }
  return ctx;
}
