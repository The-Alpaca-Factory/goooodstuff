import { getSupabase } from './supabase';

export type FeedbackResult = 'sent' | 'rate_limited' | 'failed';

export interface FeedbackPayload {
  message: string;
  honeypot: string;
  openDurationMs: number;
  turnstileToken: string;
  path: string;
  displayMode: 'browser' | 'standalone';
  analyticsConsent: boolean;
}

async function readAccessToken(): Promise<string | null> {
  try {
    const client = await getSupabase();
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function sendFeedback(
  payload: FeedbackPayload,
): Promise<FeedbackResult> {
  try {
    const token = await readAccessToken();
    const response = await fetch(`${import.meta.env.BASE_URL}api/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (response.status === 204) return 'sent';
    if (response.status === 429) return 'rate_limited';
    return 'failed';
  } catch {
    return 'failed';
  }
}
