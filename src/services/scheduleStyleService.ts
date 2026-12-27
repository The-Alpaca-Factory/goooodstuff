import type { DbClient } from '../lib/supabase';
import {
  parseScheduleStyle,
  scheduleStyleRow,
  type ScheduleStyle,
} from '../utils/scheduleStyle';
import { getOwnerError, resolveClient } from './serviceHelpers';

const TABLE = 'studio_schedule_styles';
const SIGN_IN = 'Sign in to use your saved style.';

interface Options {
  client?: DbClient;
}

// Null is a Studio with no saved style; a failed read throws.
export async function fetchScheduleStyle(
  userId: string,
  studioId: string,
  options?: Options,
): Promise<ScheduleStyle | null> {
  const client = resolveClient(options);
  // Another User's session would read no row, not an error
  const ownerError = await getOwnerError(client, userId, SIGN_IN);
  if (ownerError) throw new Error(ownerError);
  const { data, error } = await client
    .from(TABLE)
    .select('*')
    .eq('studio_id', studioId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? parseScheduleStyle(data) : null;
}

export async function saveScheduleStyle(
  userId: string,
  studioId: string,
  style: ScheduleStyle,
  options?: Options,
): Promise<void> {
  const client = resolveClient(options);
  const ownerError = await getOwnerError(client, userId, SIGN_IN);
  if (ownerError) throw new Error(ownerError);
  const { error } = await client.from(TABLE).upsert({
    studio_id: studioId,
    ...scheduleStyleRow(style),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}
