import type { AuthError, User } from '@supabase/supabase-js';
import type { DbClient } from './supabase';

// Unverified local session: fine for ids that RLS checks, never for gating privileged actions client-side.
export async function getSessionUser(
  client: DbClient,
): Promise<{ data: { user: User | null }; error: AuthError | null }> {
  const { data, error } = await client.auth.getSession();
  return { data: { user: data.session?.user ?? null }, error };
}
