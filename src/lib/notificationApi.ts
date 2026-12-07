import type { SupabaseClient } from '@supabase/supabase-js';

export type NotificationRoute = 'host-verification' | 'booking-lifecycle';

// The Worker checks this token against the project JWKS, then calls Supabase as the user so RLS applies
export async function postNotification<T>(
  client: SupabaseClient,
  route: NotificationRoute,
  body: unknown,
): Promise<T> {
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Sign in to send notifications');
  }

  const response = await fetch(`/api/notify/${route}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const result = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok) {
    throw new Error(
      result?.error ?? `Notification failed (${response.status})`,
    );
  }
  return result as T;
}
