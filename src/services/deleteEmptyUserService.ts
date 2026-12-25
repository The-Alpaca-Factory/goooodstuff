import { createApiClient } from '../lib/notificationApi';
import { supabase, type DbClient } from '../lib/supabase';

export type DeleteEmptyUserResult =
  | { error: null }
  | { error: 'user_not_empty' | 'failed' };

// The local session outlives the User, so the caller signs out after a success
export async function deleteEmptyUser(
  client: DbClient = supabase,
): Promise<DeleteEmptyUserResult> {
  try {
    const res = await createApiClient(client).api.account['delete-empty'].$post(
      {},
      {
        headers: { 'Content-Type': 'application/json' },
        init: { body: '{}' },
      },
    );
    if (res.ok) return { error: null };
    return { error: res.status === 409 ? 'user_not_empty' : 'failed' };
  } catch {
    return { error: 'failed' };
  }
}
