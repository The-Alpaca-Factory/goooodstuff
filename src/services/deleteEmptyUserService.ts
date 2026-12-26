import { createApiClient } from '../lib/notificationApi';
import { supabase, type DbClient } from '../lib/supabase';
import { getOwnerError, NOT_OWNER_ERROR } from './serviceHelpers';

export type DeleteEmptyUserResult =
  | { error: null }
  | { error: 'user_not_empty' | 'failed' | 'not_owner' };

// The local session outlives the User, so the caller signs out after a success
export async function deleteEmptyUser(
  ownerId: string,
  client: DbClient = supabase,
): Promise<DeleteEmptyUserResult> {
  try {
    const ownerError = await getOwnerError(
      client,
      ownerId,
      'Please sign in to continue.',
      NOT_OWNER_ERROR,
    );
    if (ownerError) {
      return { error: ownerError === NOT_OWNER_ERROR ? 'not_owner' : 'failed' };
    }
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
