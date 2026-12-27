import {
  readFeatureFlags,
  type FeatureFlags,
} from '../../shared/lib/featureFlags';
import { createPublicApiClient } from '../lib/notificationApi';
import { supabase, type DbClient } from '../lib/supabase';

// Sends the access token when there is one, so the Worker can target this User; without it the Worker answers as anonymous
export async function fetchFeatureFlags(
  client: DbClient = supabase,
): Promise<FeatureFlags> {
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  const res = await createPublicApiClient().api.flags.$get(
    undefined,
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  );
  if (!res.ok) throw new Error(`Feature flags failed (${res.status})`);
  return readFeatureFlags(await res.json());
}
