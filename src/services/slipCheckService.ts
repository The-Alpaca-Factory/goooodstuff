import { createApiClient, readSuccess } from '../lib/notificationApi';
import { supabase, type DbClient } from '../lib/supabase';
import { decodeSlipQrText, parseSlipQr } from '../utils/slipQr';

export const SLIP_GATE_MAX_TRIES = 3;

export type SlipGateResult =
  | { ok: true }
  | { ok: false; reason: 'no_qr' | 'in_use' };

let statusPromise: Promise<boolean> | null = null;

// The Worker owns the SLIP_CHECK_ENABLED switch. No Worker (local Vite) or any failure means off, so checkout behaves as before.
export function isSlipCheckEnabled(): Promise<boolean> {
  statusPromise ??= fetch('/api/slip-check/status')
    .then((res) => (res.ok ? res.json() : { enabled: false }))
    .then((body: { enabled?: unknown }) => body.enabled === true)
    .catch(() => false);
  return statusPromise;
}

export async function runSlipGate(
  image: Blob,
  client: DbClient | null = supabase,
): Promise<SlipGateResult> {
  const text = await decodeSlipQrText(image);
  const qr = text ? parseSlipQr(text) : null;
  if (!qr) return { ok: false, reason: 'no_qr' };
  if (!client) return { ok: true };

  const { data, error } = await client.rpc('slip_ref_in_use', {
    p_trans_ref: qr.transRef,
  });
  // The gate must not block a payment that already happened
  if (error) return { ok: true };
  return data === true ? { ok: false, reason: 'in_use' } : { ok: true };
}

// The Worker returns 202 and does nothing when the check is off. Errors are not fatal: the Host still reviews the slip.
export async function requestSlipCheck(
  bookingId: string,
  client: DbClient | null = supabase,
): Promise<boolean> {
  if (!client || !(await isSlipCheckEnabled())) return false;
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
    return false;
  }
}
