import { createApiClient, readSuccess } from '../lib/notificationApi';
import { supabase, type DbClient } from '../lib/supabase';
import { decodeSlipQrText, parseSlipQr } from '../utils/slipQr';
import { fetchFeatureFlags } from './featureFlagsService';

export const SLIP_GATE_MAX_TRIES = 3;

export type SlipGateResult =
  // transRef is the browser-read hint: the server never trusts it
  | { ok: true; transRef: string | null }
  | { ok: false; reason: 'no_qr' | 'in_use'; transRef: string | null };

export async function readSlipRef(image: Blob): Promise<string | null> {
  const text = await decodeSlipQrText(image);
  return (text ? parseSlipQr(text)?.transRef : null) ?? null;
}

// Any failure means off: checkout works as before and the Host reviews the slip
export function isSlipCheckEnabled(
  client: DbClient = supabase,
): Promise<boolean> {
  return fetchFeatureFlags(client)
    .then((flags) => flags['slip-check'])
    .catch(() => false);
}

export async function runSlipGate(
  image: Blob,
  client: DbClient = supabase,
): Promise<SlipGateResult> {
  const transRef = await readSlipRef(image);
  if (!transRef) return { ok: false, reason: 'no_qr', transRef: null };

  const { data, error } = await client.rpc('slip_ref_in_use', {
    p_trans_ref: transRef,
  });
  // A failed duplicate check lets the Booking go ahead: the Worker's Slip Check rejects a reused slip later (error tracking: #290)
  if (error) return { ok: true, transRef };
  return data === true
    ? { ok: false, reason: 'in_use', transRef }
    : { ok: true, transRef };
}

// The Worker returns 202 and does nothing when the check is off. Errors are not fatal: the Host still reviews the slip.
export async function requestSlipCheck(
  bookingId: string,
  client: DbClient = supabase,
): Promise<boolean> {
  if (!(await isSlipCheckEnabled(client))) return false;
  try {
    const api = createApiClient(client);
    const body = await readSuccess(
      await api.api.bookings[':id']['verify-slip'].$post(
        { param: { id: bookingId } },
        {
          headers: { 'Content-Type': 'application/json' },
          init: { body: '{}' },
        },
      ),
    );
    return 'queued' in body && body.queued === true;
  } catch {
    // The Booking is already saved and the Host still reviews the slip
    return false;
  }
}
