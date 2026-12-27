import { createClient } from '@supabase/supabase-js';
import type { Env, RouteContext } from './types';

export const CLIENT_OPTIONS = {
  auth: { persistSession: false, autoRefreshToken: false },
};

// Null when the secret is unset
export function serviceClientFactory(
  env: Env,
): RouteContext['createServiceClient'] {
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  return serviceKey
    ? () => createClient(env.SUPABASE_URL, serviceKey, CLIENT_OPTIONS)
    : null;
}
