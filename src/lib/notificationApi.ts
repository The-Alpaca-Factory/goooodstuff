import type { SupabaseClient } from '@supabase/supabase-js';
import { hc } from 'hono/client';
import type { AppType } from '../../worker/api';

// The Worker checks this token against the project JWKS, then calls Supabase as the user so RLS applies
export function createApiClient(client: SupabaseClient) {
  return hc<AppType>('/', {
    headers: async () => {
      const { data } = await client.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        throw new Error('Sign in to send notifications');
      }
      return { Authorization: `Bearer ${token}` };
    },
  });
}

type SuccessBody<R> = R extends { ok: true; json(): Promise<infer B> }
  ? B
  : never;

export async function readSuccess<
  R extends { ok: boolean; status: number; json(): Promise<unknown> },
>(response: R): Promise<SuccessBody<R>> {
  const body = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;
  if (!response.ok) {
    throw new Error(body?.error ?? `Notification failed (${response.status})`);
  }
  return body as SuccessBody<R>;
}
