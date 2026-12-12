import { errorFields, log } from '../log';
import {
  NOT_AUTO_CHECKED,
  formatThb,
  type PaymentVerifier,
  type SlipSource,
  type VerifiableBooking,
  type VerificationResult,
  type VerifyOutcome,
} from './verifier';

const PHONE_ACCOUNT_TYPE = '02001';
const NATIONAL_ID_ACCOUNT_TYPE = '02003';
const DATE_TOLERANCE_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 25_000;

export interface ReceiverCondition {
  accountType: string;
  accountNumber: string;
}

// Slip2Go docs do not say whether dashes are allowed, so only digits are sent
export function receiverCondition(
  promptpayId: string | null | undefined,
): ReceiverCondition | null {
  let digits = (promptpayId ?? '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('66')) {
    digits = `0${digits.slice(2)}`;
  }
  if (digits.length === 10) {
    return { accountType: PHONE_ACCOUNT_TYPE, accountNumber: digits };
  }
  if (digits.length === 13) {
    return { accountType: NATIONAL_ID_ACCOUNT_TYPE, accountNumber: digits };
  }
  return null;
}

// Slip2Go docs do not say whether the amount is a number or a string: it is a number here
export function buildCheckCondition(
  booking: VerifiableBooking,
  receiver: ReceiverCondition,
) {
  return {
    checkDuplicate: true,
    checkReceiver: [receiver],
    checkAmount: { type: 'eq', amount: booking.total },
    checkDate: {
      type: 'gte',
      date: new Date(
        new Date(booking.createdAt).getTime() - DATE_TOLERANCE_MS,
      ).toISOString(),
    },
  };
}

interface Slip2GoData {
  transRef?: unknown;
  amount?: unknown;
}

function pickData(data: unknown): {
  transRef: string | null;
  amount: number | null;
} {
  const d = (data && typeof data === 'object' ? data : {}) as Slip2GoData;
  const transRef =
    typeof d.transRef === 'string' && d.transRef.trim()
      ? d.transRef.trim()
      : null;
  const amount =
    typeof d.amount === 'number' && Number.isFinite(d.amount)
      ? d.amount
      : typeof d.amount === 'string' && Number.isFinite(Number(d.amount))
        ? Number(d.amount)
        : null;
  return { transRef, amount };
}

// Business results come back as HTTP 200, so the body `code` decides
export function mapSlip2GoResponse(
  code: string,
  data: unknown,
  booking: Pick<VerifiableBooking, 'total'>,
): VerifyOutcome {
  const { transRef, amount } = pickData(data);
  const result = (
    status: VerificationResult['status'],
    reason: string,
    withRef = true,
  ): VerifyOutcome => ({
    kind: 'result',
    result: {
      status,
      reason,
      providerRef: withRef ? transRef : null,
      amount,
      rawCode: code,
    },
  });
  const unchecked = (reason: string): VerifyOutcome => ({
    kind: 'result',
    alert: `Slip2Go ${code}: ${reason}`,
    result: {
      status: 'unchecked',
      reason: NOT_AUTO_CHECKED,
      providerRef: null,
      amount: null,
      rawCode: code,
    },
  });

  switch (code) {
    case '200000':
      // Without a bank reference we cannot catch slip reuse, so the Host decides
      return transRef
        ? result('passed', 'Verified by bank')
        : result('needs_host_review', 'No bank reference returned', false);
    case '200401':
      return result(
        'mismatch',
        "Paid to a different account than the Host's PromptPay",
      );
    case '200402':
      return result(
        'mismatch',
        amount === null
          ? `Paid a different amount, expected ${formatThb(booking.total)}`
          : `Paid ${formatThb(amount)}, expected ${formatThb(booking.total)}`,
      );
    case '200403':
      return result('mismatch', 'Slip is dated before this booking');
    case '200404':
      return { kind: 'retry_once', rawCode: code };
    case '200500':
      return result('fraud', 'Slip flagged as possibly fake', false);
    // Slip2Go returns this for any slip its account saw before, retries included: not a signal on its own
    case '200501':
      return result('duplicate', 'Slip2Go has seen this slip before');
    case '200502':
    case '429000':
    case '500500':
    case '500503':
      return { kind: 'retry', rawCode: code, reason: `Slip2Go ${code}` };
    case '401004':
    case '401005':
    case '401006':
      return unchecked('package expired, out of tokens or out of credit');
  }
  if (code.startsWith('401')) return unchecked('authorization problem');
  if (code.startsWith('5')) {
    return { kind: 'retry', rawCode: code, reason: `Slip2Go ${code}` };
  }
  return unchecked('unexpected response');
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export class Slip2GoVerifier implements PaymentVerifier {
  readonly provider = 'slip2go';

  constructor(
    private readonly apiUrl: string,
    private readonly secretKey: string,
    private readonly doFetch: typeof fetch = fetch,
  ) {}

  async verify(
    booking: VerifiableBooking,
    slip: SlipSource,
  ): Promise<VerifyOutcome> {
    const receiver = receiverCondition(booking.promptpayId);
    if (!receiver) {
      return {
        kind: 'result',
        result: {
          status: 'needs_host_review',
          reason: "The Host's PromptPay ID is missing or not usable",
          providerRef: null,
          amount: null,
          rawCode: null,
        },
      };
    }

    const { base64, mimeType } = await slip.load();
    let response: Response;
    try {
      // Called as a plain function: Workers throws "Illegal invocation" for this.doFetch(...) when it is the global fetch.
      const doFetch = this.doFetch;
      response = await doFetch(
        `${this.apiUrl.replace(/\/+$/, '')}/api/verify-slip/qr-base64/info`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            payload: {
              imageBase64: `data:${mimeType};base64,${base64}`,
              checkCondition: buildCheckCondition(booking, receiver),
            },
          }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
    } catch (error) {
      log('warn', 'slip2go request failed', errorFields(error));
      return {
        kind: 'retry',
        rawCode: 'network',
        reason: 'Slip2Go unreachable',
      };
    }

    let body = null as { code?: unknown; data?: unknown } | null;
    try {
      body = (await response.json()) as typeof body;
    } catch {
      body = null;
    }
    const code = typeof body?.code === 'string' ? body.code : null;
    if (!code) {
      return response.status >= 500 || response.status === 429
        ? {
            kind: 'retry',
            rawCode: String(response.status),
            reason: `Slip2Go HTTP ${response.status}`,
          }
        : mapSlip2GoResponse(String(response.status), null, booking);
    }
    return mapSlip2GoResponse(code, body?.data, booking);
  }
}
