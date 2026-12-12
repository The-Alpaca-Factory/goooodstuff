// Provider-neutral seam for checking a paid Transfer Slip. Slip2Go implements it now; the phase 2 gateway reuses the table and the confirm RPC.
export type VerificationStatus =
  | 'passed'
  | 'mismatch'
  | 'not_found'
  | 'fraud'
  | 'duplicate'
  | 'unchecked'
  | 'needs_host_review';

export interface VerifiableBooking {
  id: string;
  // THB, whole baht
  total: number;
  createdAt: string;
  // Decoded from the Host's Static PromptPay QR at upload; null when the QR was unreadable
  promptpayTargetType: string | null;
  promptpayTarget: string | null;
}

export interface SlipSource {
  path: string;
  load(): Promise<{ base64: string; mimeType: string }>;
}

export interface VerificationResult {
  status: VerificationStatus;
  reason: string;
  providerRef: string | null;
  amount: number | null;
  rawCode: string | null;
}

export type VerifyOutcome =
  // A final result to record
  | { kind: 'result'; result: VerificationResult; alert?: string }
  // A temporary failure: the queue retries with backoff, then the consumer marks it unchecked
  | { kind: 'retry'; rawCode: string; reason: string }
  // Not found: look once more after a short delay, then treat it as a mismatch
  | { kind: 'retry_once'; rawCode: string };

export interface PaymentVerifier {
  readonly provider: string;
  verify(booking: VerifiableBooking, slip: SlipSource): Promise<VerifyOutcome>;
}

export const NOT_AUTO_CHECKED = 'Not auto-checked: review the slip';

export function formatThb(amount: number): string {
  return `฿${Number(amount).toLocaleString('en-US')}`;
}
