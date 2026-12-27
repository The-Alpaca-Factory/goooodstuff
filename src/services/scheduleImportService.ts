import { createApiClient } from '../lib/notificationApi';
import { getSupabase } from '../lib/supabase';
import type { ScheduleImportPayload } from '../../worker/routes/scheduleImport';
import type { DraftSession } from '../../shared/utils/scheduleImport';

export interface AiCredits {
  left: number;
  resetDate: string;
}

export async function fetchAiCredits(): Promise<AiCredits | null> {
  const client = await getSupabase();
  const { data, error } = await client.rpc('my_ai_credits');
  if (error) throw error;
  const row = data?.[0];
  return row ? { left: row.credits_left, resetDate: row.reset_date } : null;
}

export interface ScheduleImportResult {
  sessions: DraftSession[];
  titlesWithoutTime: string[];
  pastDropped: number;
}

const REFUSALS = [
  'studio_not_approved',
  'no_ai_credits',
  'ai_day_limit',
  'ai_minute_limit',
  'ai_budget_exhausted',
  'import_failed',
  'too_many_dates',
  'interrupted',
  'unavailable',
  'invalid_input',
  'unsupported_type',
  'too_large',
] as const;

const BY_STATUS = {
  401: 'signed_out',
  404: 'off',
  413: 'too_large',
  429: 'rate_limited',
} as const;

export type ScheduleImportError =
  | (typeof REFUSALS)[number]
  | (typeof BY_STATUS)[keyof typeof BY_STATUS]
  | 'only_past'
  | 'no_schedule'
  | 'connection'
  | 'unknown';

export type ScheduleImportAnswer =
  | { ok: true; result: ScheduleImportResult }
  | {
      ok: false;
      error: ScheduleImportError;
      // Null when the Worker could not settle, undefined when no credit was involved
      creditsLeft?: number | null;
      resetDate?: string;
      titlesWithoutTime?: string[];
    };

interface Body extends Partial<ScheduleImportResult> {
  ok?: boolean;
  error?: string;
  outcome?: 'drafts' | 'only_past' | 'no_schedule';
  creditsLeft?: number | null;
  resetDate?: string;
}

export function readImportAnswer(
  status: number,
  body: Body | null,
): ScheduleImportAnswer {
  if (status === 200 && body?.ok && body.outcome) {
    const { outcome, creditsLeft, titlesWithoutTime = [] } = body;
    if (outcome !== 'drafts') {
      return { ok: false, error: outcome, creditsLeft, titlesWithoutTime };
    }
    return {
      ok: true,
      result: {
        sessions: body.sessions ?? [],
        titlesWithoutTime,
        pastDropped: body.pastDropped ?? 0,
      },
    };
  }
  // A platform error page, such as Cloudflare 1102, says nothing about the credit
  if (!body) return { ok: false, error: 'import_failed' };
  const error =
    REFUSALS.find((code) => code === body?.error) ??
    BY_STATUS[status as keyof typeof BY_STATUS] ??
    'unknown';
  return {
    ok: false,
    error,
    creditsLeft: body?.creditsLeft,
    resetDate: body?.resetDate,
  };
}

// The Worker gives the model 100 seconds; past this the connection is lost
const REQUEST_LIMIT_MS = 150_000;

export async function requestScheduleImport(
  input: ScheduleImportPayload,
  signal: AbortSignal,
): Promise<ScheduleImportAnswer> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  if (signal.aborted) abort();
  const timer = setTimeout(abort, REQUEST_LIMIT_MS);
  try {
    const api = createApiClient(await getSupabase());
    const response = await api.api['schedule-import'].$post(
      { json: input },
      { init: { signal: controller.signal } },
    );
    const body = (await response.json().catch(() => null)) as Body | null;
    return readImportAnswer(response.status, body);
  } catch {
    // No answer arrived, so neither the schedule nor the credit is known
    const offline = navigator.onLine === false;
    return { ok: false, error: offline ? 'connection' : 'interrupted' };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}
