import type { SupabaseClient } from '@supabase/supabase-js';

// No screen calls host_cancel_session in this release phase, so the tests call the RPC themselves
export async function hostCancelSession(
  sessionId: string,
  reason: string,
  client: SupabaseClient,
) {
  const { data, error } = await client.rpc('host_cancel_session', {
    p_session_id: sessionId,
    p_reason: reason,
  });
  return {
    bookings: (data ?? []) as Array<{
      id: string;
      status: string;
      cancelled_at: string | null;
    }>,
    error: error?.message ?? null,
  };
}
