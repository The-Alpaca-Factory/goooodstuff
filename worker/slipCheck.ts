import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { captureWorkerEvent } from './analytics';
import { reportError } from './errorTracking';
import { errorFields, log } from './log';
import {
  bytesToBase64,
  fetchTransport,
  Slip2GoVerifier,
} from './payments/slip2go';
import { cannedTransport } from './payments/stub';
import {
  NOT_AUTO_CHECKED,
  type PaymentVerifier,
  type VerificationResult,
  type VerifyOutcome,
} from './payments/verifier';
import { sendLifecycleEmail, type BookingRow } from './routes/bookingLifecycle';
import { sendBookingPushes } from './bookingPush';
import { PREVIOUS_QR_REASON } from '../shared/utils/slipCheck';
import type { Env } from './types';

export const SLIP_CHECK_MAX_ATTEMPTS = 5;
const NOT_FOUND_RETRY_DELAY_SECONDS = 120;
const BACKOFF_BASE_SECONDS = 30;
const BACKOFF_MAX_SECONDS = 900;
const TRANSFER_SLIPS_BUCKET = 'transfer-slips';
const ACTIVE_STATUS = 'pending_verification';
const CONFLICT_REASON = 'Slip reference conflict: review the slip';
const REUSED_REASON = 'This Transfer Slip was already used for another booking';

export interface SlipCheckMessage {
  bookingId: string;
  // Set by claim_slip_check; kept across requeues. Missing on messages queued before the deploy.
  jobId?: string;
  // Honored only by the stub verifier
  stubCode?: string;
  notFoundRetried?: boolean;
}

// The stub never runs in production, even if a stray var asks for it
export function useStubVerifier(env: Env): boolean {
  return (
    (env.SLIP_VERIFIER as string) === 'stub' && env.ENVIRONMENT !== 'production'
  );
}

export function createVerifier(
  env: Env,
  stubCode: string | null,
  doFetch: typeof fetch = fetch,
): PaymentVerifier {
  return new Slip2GoVerifier(
    env.SLIP2GO_API_URL,
    env.SLIP2GO_SECRET_KEY,
    useStubVerifier(env) ? cannedTransport(stubCode) : fetchTransport(doFetch),
  );
}

interface BookingRecord {
  id: string;
  status: string;
  total: number;
  created_at: string;
  guest_user_id: string | null;
  transfer_slip_path: string | null;
  slip_replaced_at: string | null;
  listing_id: string;
  studio_id: string;
  session_id: string;
}

interface VerificationRow {
  id: string;
  status: string;
  reason: string | null;
  created_at: string;
}

type JobMessage = Pick<
  Message<SlipCheckMessage>,
  'id' | 'body' | 'attempts' | 'ack' | 'retry'
>;

export interface SlipCheckDeps {
  admin: SupabaseClient;
  verifier: PaymentVerifier;
  env: Env;
  ctx?: Pick<ExecutionContext, 'waitUntil'>;
  requeue: (body: SlipCheckMessage, delaySeconds: number) => Promise<void>;
  fetchImpl?: typeof fetch;
}

interface BookingTargetRow {
  target_type: string;
  target: string;
}

function promptpayTargetOf(copy: BookingTargetRow | null) {
  return {
    promptpayTargetType: copy?.target_type ?? null,
    promptpayTarget: copy?.target ?? null,
  };
}

function backoffSeconds(attempts: number): number {
  return Math.min(
    BACKOFF_BASE_SECONDS * 2 ** (attempts - 1),
    BACKOFF_MAX_SECONDS,
  );
}

// The service role can read every slip, so the path must be exactly <guest id>/<file name>, with no way to climb out of that folder
export function isSafeSlipPath(
  path: string,
  guestUserId: string | null,
): boolean {
  if (!guestUserId || /\.\.|\\|\/\/|%/.test(path)) return false;
  return (
    path.startsWith(`${guestUserId}/`) &&
    new RegExp(`^${guestUserId}/[A-Za-z0-9_-][A-Za-z0-9._-]*$`).test(path)
  );
}

export async function loadSlip(
  admin: SupabaseClient,
  path: string,
  guestUserId: string | null,
) {
  if (!isSafeSlipPath(path, guestUserId)) {
    throw new Error('Transfer Slip path is not allowed');
  }
  const { data, error } = await admin.storage
    .from(TRANSFER_SLIPS_BUCKET)
    .download(path);
  if (error || !data) {
    throw new Error(
      `Could not read the Transfer Slip: ${error?.message ?? 'empty'}`,
    );
  }
  return {
    base64: bytesToBase64(new Uint8Array(await data.arrayBuffer())),
    mimeType: data.type || 'image/jpeg',
  };
}

type NotifyRows = Parameters<typeof sendLifecycleEmail>[1];

async function loadNotifyRows(
  admin: SupabaseClient,
  bookingId: string,
): Promise<NotifyRows | null> {
  const { data: booking } = await admin
    .from('bookings')
    .select(
      'id, ticket_code, guest_user_id, guest_name, adults, youths, total, studio_id, listing_id, session_id, status, rejection_reason, overdue_reminder_sent_at',
    )
    .eq('id', bookingId)
    .maybeSingle<BookingRow>();
  if (!booking) return null;
  const [{ data: studio }, { data: listing }, { data: session }] =
    await Promise.all([
      admin
        .from('studios')
        .select('name, owner_id')
        .eq('id', booking.studio_id)
        .maybeSingle<{ name: string; owner_id: string }>(),
      admin
        .from('listings')
        .select('title, slug')
        .eq('id', booking.listing_id)
        .maybeSingle<{ title: string; slug: string }>(),
      admin
        .from('sessions')
        .select('starts_at, cancel_reason')
        .eq('id', booking.session_id)
        .maybeSingle<{ starts_at: string; cancel_reason: string | null }>(),
    ]);
  return studio ? { booking, studio, listing, session } : null;
}

function pushContext(deps: SlipCheckDeps) {
  return {
    env: deps.env,
    fetch: deps.fetchImpl ?? fetch,
    createServiceClient: () => deps.admin,
    waitUntil: (promise: Promise<unknown>) => {
      if (deps.ctx) deps.ctx.waitUntil(promise);
      else void promise;
    },
  };
}

// The email and the push are independent: a failure of one never stops the other
async function notify(
  deps: SlipCheckDeps,
  event: 'booking_approved' | 'booking_rejected',
  bookingId: string,
) {
  try {
    const rows = await loadNotifyRows(deps.admin, bookingId);
    if (!rows) return;
    sendBookingPushes(pushContext(deps), event, rows, 'slip_check');
    const result = await sendLifecycleEmail(
      event,
      rows,
      deps.admin,
      deps.env,
      deps.fetchImpl ?? fetch,
    );
    if (!result.ok) {
      log('warn', 'slip check notification not sent', {
        event,
        error: result.error,
      });
    }
  } catch (error) {
    log('warn', 'slip check notification failed', {
      event,
      ...errorFields(error),
    });
  }
}

// The check left the Booking pending, so the Host has a slip to review (the upload email already went out)
async function notifyHostToReview(deps: SlipCheckDeps, bookingId: string) {
  try {
    const rows = await loadNotifyRows(deps.admin, bookingId);
    if (!rows) return;
    sendBookingPushes(pushContext(deps), 'slip_uploaded', rows, 'slip_check');
  } catch (error) {
    log('warn', 'slip check push failed', errorFields(error));
  }
}

async function insertVerification(
  deps: SlipCheckDeps,
  bookingId: string,
  result: VerificationResult,
) {
  const { data, error } = await deps.admin
    .from('payment_verifications')
    .insert({
      booking_id: bookingId,
      provider: deps.verifier.provider,
      status: result.status,
      reason: result.reason,
      provider_ref: result.providerRef,
      amount: result.amount,
      raw_code: result.rawCode,
    })
    .select('id')
    .single<{ id: string }>();
  if (!error && data?.id) {
    captureWorkerEvent(
      deps.env,
      deps.ctx,
      'slip_checked',
      {
        status: result.status,
        raw_code: result.rawCode,
        provider: deps.verifier.provider,
      },
      deps.fetchImpl ?? fetch,
    );
  }
  return { id: data?.id ?? null, error };
}

// A read error throws, so the job is retried rather than auto-confirming
async function paidToPreviousQr(
  deps: SlipCheckDeps,
  bookingId: string,
): Promise<boolean> {
  const { data, error } = await deps.admin
    .from('bookings')
    .select('paid_to_previous_qr')
    .eq('id', bookingId)
    .maybeSingle<{ paid_to_previous_qr: boolean }>();
  if (error) throw new Error(`booking read failed: ${error.message}`);
  return data?.paid_to_previous_qr === true;
}

async function confirm(
  deps: SlipCheckDeps,
  bookingId: string,
  verificationId: string,
) {
  if (await paidToPreviousQr(deps, bookingId)) return;
  const { error } = await deps.admin.rpc('system_confirm_booking', {
    p_booking_id: bookingId,
    p_verification_id: verificationId,
  });
  if (error) {
    // 22023: a Host approved, rejected or cancelled in the meantime, so there is nothing left to confirm
    if (error.code === '22023') {
      log('info', 'slip check confirm skipped', {
        bookingId,
        code: error.code,
      });
      // Still pending means the refusal was a reference conflict: leave the Host a badge instead of a stuck Booking
      const { data: booking } = await deps.admin
        .from('bookings')
        .select('status')
        .eq('id', bookingId)
        .maybeSingle<{ status: string }>();
      if (booking?.status === ACTIVE_STATUS) {
        await insertVerification(deps, bookingId, {
          status: 'duplicate',
          reason: CONFLICT_REASON,
          providerRef: null,
          amount: null,
          rawCode: 'conflict',
        });
        await notifyHostToReview(deps, bookingId);
      }
      return;
    }
    throw new Error(`system_confirm_booking failed: ${error.message}`);
  }
  await notify(deps, 'booking_approved', bookingId);
}

async function rejectDuplicate(
  deps: SlipCheckDeps,
  bookingId: string,
  result: VerificationResult,
) {
  const { id, error: insertError } = await insertVerification(deps, bookingId, {
    ...result,
    status: 'duplicate',
    reason: REUSED_REASON,
  });
  if (insertError || !id) {
    throw new Error(
      `payment_verifications insert failed: ${insertError?.message}`,
    );
  }
  await finishReject(deps, bookingId, id);
}

async function finishReject(
  deps: SlipCheckDeps,
  bookingId: string,
  verificationId: string,
) {
  const { error } = await deps.admin.rpc('system_reject_duplicate_slip', {
    p_booking_id: bookingId,
    p_verification_id: verificationId,
  });
  if (error) {
    if (error.code === '22023') return;
    throw new Error(`system_reject_duplicate_slip failed: ${error.message}`);
  }
  await notify(deps, 'booking_rejected', bookingId);
}

async function confirmExistingPass(
  deps: SlipCheckDeps,
  bookingId: string,
  providerRef: string | null,
): Promise<boolean> {
  if (!providerRef) return false;
  const { data } = await deps.admin
    .from('payment_verifications')
    .select('id')
    .eq('booking_id', bookingId)
    .eq('status', 'passed')
    .eq('provider_ref', providerRef)
    .maybeSingle<{ id: string }>();
  if (!data) return false;
  await confirm(deps, bookingId, data.id);
  return true;
}

// Records the result, then confirms, rejects or leaves the Booking pending for the Host
async function applyResult(
  deps: SlipCheckDeps,
  bookingId: string,
  original: VerificationResult,
) {
  let result = original;
  if (result.providerRef) {
    const { data: conflict, error } = await deps.admin.rpc(
      'slip_ref_conflict',
      {
        p_provider_ref: result.providerRef,
        p_except_booking_id: bookingId,
      },
    );
    if (error) throw new Error(`slip_ref_conflict failed: ${error.message}`);
    if (conflict === 'active') {
      await rejectDuplicate(deps, bookingId, result);
      return;
    }
    if (
      result.status === 'passed' &&
      (conflict === 'other' || conflict === 'hint')
    ) {
      // The slip may be a reuse we cannot prove, so the Host decides
      result = {
        ...result,
        status: 'duplicate',
        reason:
          'This Transfer Slip may have been used for another booking: review it',
      };
    }
  }

  // Slip2Go 200501 means "seen before", which includes a retry of this very Booking. It never confirms on its own.
  if (result.status === 'duplicate' && result.rawCode === '200501') {
    if (await confirmExistingPass(deps, bookingId, result.providerRef)) return;
    result = {
      ...result,
      status: 'needs_host_review',
      reason: 'Slip2Go has seen this slip before: review it',
    };
  }

  // The Host may never have received money sent to a previous QR, so only the Host confirms it
  const hostOnly =
    result.status === 'passed' && (await paidToPreviousQr(deps, bookingId));
  if (hostOnly) result = { ...result, reason: PREVIOUS_QR_REASON };

  const { id, error } = await insertVerification(deps, bookingId, result);
  if (error?.code === '23505' && result.status === 'passed') {
    // Another job won the race for this bank transaction
    await rejectDuplicate(deps, bookingId, result);
    return;
  }
  if (error || !id) {
    throw new Error(`payment_verifications insert failed: ${error?.message}`);
  }
  if (result.status === 'passed' && !hostOnly) {
    await confirm(deps, bookingId, id);
  } else await notifyHostToReview(deps, bookingId);
}

function unchecked(rawCode: string | null): VerificationResult {
  return {
    status: 'unchecked',
    reason: NOT_AUTO_CHECKED,
    providerRef: null,
    amount: null,
    rawCode,
  };
}

// True when the booking already has a result for its current slip, so the job ends here
async function replayRecordedResult(
  message: JobMessage,
  deps: SlipCheckDeps,
  booking: BookingRecord,
): Promise<boolean> {
  const { bookingId } = message.body;
  const { admin } = deps;
  const { data: latest } = await admin
    .from('payment_verifications')
    .select('id, status, reason, created_at')
    .eq('booking_id', bookingId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle<VerificationRow>();
  const forCurrentSlip =
    latest &&
    (!booking.slip_replaced_at || latest.created_at > booking.slip_replaced_at);
  if (forCurrentSlip) {
    // A redelivered job whose result is recorded: only a passed result may still need its confirm
    if (latest.status === 'passed') await confirm(deps, bookingId, latest.id);
    // A reject that failed after its row was written: finish it
    if (latest.status === 'duplicate' && latest.reason === REUSED_REASON) {
      await finishReject(deps, bookingId, latest.id);
    }
    message.ack();
    return true;
  }
  return false;
}

// The Target copied when the Booking was made: a later QR swap must not fail a correct slip
async function loadBookingTarget(
  deps: SlipCheckDeps,
  bookingId: string,
): Promise<BookingTargetRow | null> {
  const { data, error } = await deps.admin
    .from('booking_promptpay_targets')
    .select('target_type, target')
    .eq('booking_id', bookingId)
    .maybeSingle<BookingTargetRow>();
  if (error) {
    // The check goes on without a receiver and the Host reviews the slip
    log('warn', 'slip check could not read the PromptPay target', {
      bookingId,
      message: error.message,
    });
    return null;
  }
  return data;
}

async function applyOutcome(
  message: JobMessage,
  deps: SlipCheckDeps,
  outcome: VerifyOutcome,
): Promise<void> {
  const { bookingId, notFoundRetried } = message.body;
  if (outcome.kind === 'retry') {
    log('warn', 'slip check will retry', {
      bookingId,
      attempts: message.attempts,
      rawCode: outcome.rawCode,
      reason: outcome.reason,
    });
    if (message.attempts < SLIP_CHECK_MAX_ATTEMPTS) {
      message.retry({ delaySeconds: backoffSeconds(message.attempts) });
      return;
    }
    reportError(
      deps.env,
      deps.ctx,
      new Error(`Slip check gave up: ${outcome.reason}`),
    );
    await applyResult(deps, bookingId, unchecked(outcome.rawCode));
    message.ack();
    return;
  }

  if (outcome.kind === 'retry_once') {
    if (!notFoundRetried) {
      await deps.requeue(
        { ...message.body, notFoundRetried: true },
        NOT_FOUND_RETRY_DELAY_SECONDS,
      );
    } else {
      await applyResult(deps, bookingId, {
        status: 'not_found',
        reason: 'Slip not found at the bank',
        providerRef: null,
        amount: null,
        rawCode: outcome.rawCode,
      });
    }
    message.ack();
    return;
  }

  if (outcome.alert) {
    reportError(
      deps.env,
      deps.ctx,
      new Error(`Slip check ops alert: ${outcome.alert}`),
    );
  }
  await applyResult(deps, bookingId, outcome.result);
  message.ack();
}

export async function processSlipCheck(
  message: JobMessage,
  deps: SlipCheckDeps,
): Promise<void> {
  const { bookingId } = message.body;
  const { admin } = deps;

  const { data: booking, error: bookingError } = await admin
    .from('bookings')
    .select(
      'id, status, total, created_at, guest_user_id, transfer_slip_path, slip_replaced_at, listing_id, studio_id, session_id',
    )
    .eq('id', bookingId)
    .maybeSingle<BookingRecord>();
  if (bookingError)
    throw new Error(`booking read failed: ${bookingError.message}`);
  if (
    !booking ||
    booking.status !== ACTIVE_STATUS ||
    !booking.transfer_slip_path
  ) {
    message.ack();
    return;
  }

  if (await replayRecordedResult(message, deps, booking)) return;

  if (!isSafeSlipPath(booking.transfer_slip_path, booking.guest_user_id)) {
    reportError(
      deps.env,
      deps.ctx,
      new Error('Slip check refused an unsafe slip path'),
    );
    await applyResult(deps, bookingId, {
      status: 'needs_host_review',
      reason: 'Transfer Slip could not be read automatically',
      providerRef: null,
      amount: null,
      rawCode: null,
    });
    message.ack();
    return;
  }

  const target = await loadBookingTarget(deps, bookingId);

  // Only the job that claimed the slip may call the provider (it charges per call)
  const { data: owns, error: startError } = await admin.rpc(
    'system_start_slip_check',
    { p_booking_id: bookingId, p_job_id: message.body.jobId ?? null },
  );
  if (startError) {
    throw new Error(`system_start_slip_check failed: ${startError.message}`);
  }
  if (owns !== true) {
    message.ack();
    return;
  }

  const path = booking.transfer_slip_path;
  const outcome = await deps.verifier.verify(
    {
      id: booking.id,
      total: booking.total,
      createdAt: booking.created_at,
      ...promptpayTargetOf(target),
    },
    { path, load: () => loadSlip(admin, path, booking.guest_user_id) },
  );

  await applyOutcome(message, deps, outcome);
}

// An exception is retried with backoff; on the last attempt the Host gets a "Not auto-checked" badge
export async function handleJobError(
  message: JobMessage,
  deps: SlipCheckDeps,
  error: unknown,
): Promise<void> {
  log('error', 'slip check job failed', {
    bookingId: message.body.bookingId,
    attempts: message.attempts,
    ...errorFields(error),
  });
  if (message.attempts < SLIP_CHECK_MAX_ATTEMPTS) {
    message.retry({ delaySeconds: backoffSeconds(message.attempts) });
    return;
  }
  reportError(deps.env, deps.ctx, error);
  try {
    await applyResult(deps, message.body.bookingId, unchecked('error'));
  } catch (recordError) {
    log(
      'error',
      'slip check could not record the failure',
      errorFields(recordError),
    );
  }
  message.ack();
}

export async function handleSlipCheckBatch(
  batch: MessageBatch<SlipCheckMessage>,
  env: Env,
  ctx: ExecutionContext,
): Promise<void> {
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  for (const message of batch.messages) {
    const deps: SlipCheckDeps = {
      admin,
      env,
      ctx,
      verifier: createVerifier(env, message.body.stubCode ?? null),
      requeue: async (body, delaySeconds) => {
        await env.SLIP_CHECK_QUEUE.send(body, { delaySeconds });
      },
    };
    try {
      await processSlipCheck(message, deps);
    } catch (error) {
      await handleJobError(message, deps, error);
    }
  }
}
