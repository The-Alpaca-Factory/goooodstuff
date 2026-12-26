import type { Session, User } from '@supabase/supabase-js';
import type { ProfileRow, StudioRow } from '../lib/supabase';
import type { ProfileDbPatch } from '../services/accountService';
import { createContext, useContext } from 'react';

export interface AuthSessionValue {
  authLoading: boolean;
  forcedSignOutCount: number;
  session: Session | null;
  user: User | null;
  // Reads the live value: for work that ends after its screen closed
  getUserId: () => string | null;
  // Set when a saved session cannot be refreshed with no connection: the Guest is still the owner of the offline copy (#447)
  offlineUserId: string | null;
  // The app could not connect and no User is restored: screens must not say that there is no data
  connectionFailed: boolean;
  retryConnection: () => Promise<void>;
  // With an owner, ends only that User's session. True when another User keeps theirs
  signOutAuth: (ownerId?: string) => Promise<boolean>;
}

export type ProfileStatus = 'loading' | 'ready' | 'failed';

export interface AccountValue {
  dbProfile: ProfileRow | null;
  // Signed-in User only: a signed-out visitor is always 'ready'
  profileStatus: ProfileStatus;
  retryProfile: () => Promise<void>;
  dbStudio: StudioRow | null;
  refreshProfileAndStudio: () => Promise<void>;
  saveProfileToDb: (patch: ProfileDbPatch) => Promise<{ error: string | null }>;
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
