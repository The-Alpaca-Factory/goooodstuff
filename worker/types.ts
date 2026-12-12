import type { SupabaseClient } from '@supabase/supabase-js';

// Bindings and required secrets come from `wrangler types`; the Resend values are optional, so they are not in secrets.required
export interface Env extends Cloudflare.Env {
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  EMAIL_FROM?: string;
  ADMIN_NOTIFICATION_EMAIL?: string;
  // Error tracking is off when POSTHOG_KEY (the public project key) is unset; the deploy passes all three as vars
  POSTHOG_KEY?: string;
  ENVIRONMENT?: string;
  RELEASE?: string;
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
