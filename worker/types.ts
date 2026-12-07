import type { SupabaseClient } from '@supabase/supabase-js';

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  EMAIL_FROM?: string;
  ADMIN_NOTIFICATION_EMAIL?: string;
}

export interface RouteContext {
  env: Env;
  userId: string;
  // Carries the caller's access token, so every query runs under RLS as that user
  userClient: SupabaseClient;
  // Only for reading recipient emails after authorization; absent when the secret is unset
  createServiceClient: (() => SupabaseClient) | null;
  fetch: typeof fetch;
}
