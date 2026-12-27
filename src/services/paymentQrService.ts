import { getSupabase, type DbClient } from '../lib/supabase';
import type { PromptPayQrConfig } from '../../shared/types';
import type { DbPaymentDestination } from '../../shared/services/listingCardMapper';

export const PRIVATE_QR_BUCKET = 'promptpay-qrs-private';
// Holds every QR uploaded before #512 until the copy script has run
const PUBLIC_QR_BUCKET = 'promptpay-qrs';
export const QR_LINK_SECONDS = 10 * 60;

const QR_REFERENCE =
  /^https?:\/\/[^/?#]+\/storage\/v1\/object\/(?:public|authenticated)\/promptpay-qrs(?:-private)?\/([^?#]+)/;

export function qrObjectPath(reference: string): string | null {
  return QR_REFERENCE.exec(reference)?.[1] ?? null;
}

// Never log the result: a signed link opens the QR to anyone who has it
export async function createQrLink(
  client: DbClient,
  reference: string,
): Promise<string | null> {
  const path = qrObjectPath(reference);
  // A data URL or an outside URL is already what the browser can show
  if (!path) return reference;
  for (const bucket of [PRIVATE_QR_BUCKET, PUBLIC_QR_BUCKET]) {
    // The batch call answers 200 for a missing object, so an image not copied yet logs no browser error
    const { data } = await client.storage
      .from(bucket)
      .createSignedUrls([path], QR_LINK_SECONDS);
    if (data?.[0]?.signedUrl) return data[0].signedUrl;
  }
  return null;
}

interface DbPayerDetails {
  qr_id: string | null;
  qr_url: string;
  account_name: string | null;
  promptpay_id: string | null;
  promptpay_id_masked: boolean;
}

export async function fetchPayerQr(
  listingId: string,
  signal?: AbortSignal,
): Promise<{ qr: PromptPayQrConfig | undefined; error: string | null }> {
  const client = await getSupabase();
  const request = client.rpc('get_payment_details', {
    p_listing_id: listingId,
  });
  const { data, error } = await (signal
    ? request.abortSignal(signal)
    : request);
  if (error) {
    return {
      qr: undefined,
      error:
        error.message === 'payment_details_rate_limited'
          ? error.hint
          : 'Could not load the PromptPay QR.',
    };
  }
  const details = data as unknown as DbPayerDetails | null;
  if (!details) return { qr: undefined, error: null };
  return {
    qr: {
      qrImageUrl: details.qr_url,
      ...(details.qr_id ? { id: details.qr_id } : {}),
      ...(details.account_name ? { accountName: details.account_name } : {}),
      ...(details.promptpay_id ? { promptPayId: details.promptpay_id } : {}),
      ...(details.promptpay_id_masked ? { promptPayIdMasked: true } : {}),
    },
    error: null,
  };
}

export interface HostPaymentDetails {
  listing_id: string;
  destination: DbPaymentDestination;
  own: {
    promptpay_qr_url: string | null;
    promptpay_account_name: string | null;
    promptpay_id: string | null;
    promptpay_target_type: string | null;
    promptpay_target: string | null;
  };
}

export async function fetchHostPaymentDetails(
  client: DbClient,
  listingIds: string[],
): Promise<{ details: HostPaymentDetails[]; error: string | null }> {
  if (listingIds.length === 0) return { details: [], error: null };
  const { data, error } = await client.rpc('get_host_payment_details', {
    p_listing_ids: listingIds,
  });
  if (error) return { details: [], error: error.message };
  return {
    details: (data ?? []) as unknown as HostPaymentDetails[],
    error: null,
  };
}
