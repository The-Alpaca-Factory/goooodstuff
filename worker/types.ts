import type { SupabaseClient } from '@supabase/supabase-js';

// Bindings and required secrets come from `wrangler types`; the Resend values are optional, so they are not in secrets.required
export interface Env extends Cloudflare.Env {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  ADMIN_NOTIFICATION_EMAIL?: string;
  // Error tracking is off when POSTHOG_KEY (the public project key) is unset; the deploy passes all three as vars
  POSTHOG_KEY?: string;
  ENVIRONMENT?: string;
  RELEASE?: string;
  // Web Push is off unless all three are set. Public key: base64url, sent to browsers. Private key: the raw key, base64url. Subject: a mailto: or https: contact. Create the pair with `bun run vapid:generate`.
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  // E2E only: shortens the Discover cache time. Unset or invalid means LISTINGS_TTL_MS.
  DISCOVER_TTL_MS?: string;
}

export interface RouteContext {
  env: Env;
  userId: string;
  // Carries the caller's access token, so every query runs under RLS as that user
  userClient: SupabaseClient;
  // Only for reading recipient emails after authorization; absent when the secret is unset
  createServiceClient: (() => SupabaseClient) | null;
  fetch: typeof fetch;
  // Runs work after the response is sent, so a slow push never delays the caller
  waitUntil: (promise: Promise<unknown>) => void;
}
