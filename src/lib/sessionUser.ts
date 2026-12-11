import type { AuthError, SupabaseClient, User } from '@supabase/supabase-js';

// getSession reads local storage; getUser is a network call. RLS still enforces identity on every query.
export async function getSessionUser(
  client: SupabaseClient,
): Promise<{ data: { user: User | null }; error: AuthError | null }> {
  const { data, error } = await client.auth.getSession();
  return { data: { user: data.session?.user ?? null }, error };
}
