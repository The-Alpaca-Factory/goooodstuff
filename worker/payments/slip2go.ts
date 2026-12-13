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

const ACCOUNT_TYPES: Record<string, string> = {
  phone: '02001',
  national_id: '02003',
  ewallet: '02004',
};
const QR_UNREADABLE = 'Host QR could not be read: review the slip';
const SHOP_QR = 'Shop QR: check the receiver';
const DATE_TOLERANCE_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 25_000;

export interface ReceiverCondition {
  accountType: string;
  accountNumber: string;
}

// A biller (shop QR) or a missing target has no account type: the receiver is not checked
export function receiverCondition(
  target: { type: string | null; target: string | null } | null | undefined,
): ReceiverCondition | null {
  const accountType = target?.type ? ACCOUNT_TYPES[target.type] : undefined;
  if (!accountType || !target?.target) return null;
  return { accountType, accountNumber: target.target };
}

// Slip2Go docs do not say whether the amount is a number or a string: it is a number here
export function buildCheckCondition(
  booking: VerifiableBooking,
  receiver: ReceiverCondition | null,
) {
  return {
    checkDuplicate: true,
    ...(receiver ? { checkReceiver: [receiver] } : {}),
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

const NAME_KEY = /name/i;
const MAX_DEPTH = 5;

// Only the shape and the last 4 digits reach the logs: names are dropped and runs over 6 digits (accounts, IDs) masked
export function maskForLog(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return value.replace(/\d+/g, (digits) =>
      digits.length > 6
        ? `${'x'.repeat(digits.length - 4)}${digits.slice(-4)}`
        : digits,
    );
  }
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    value === null
  ) {
    return value;
  }
  if (depth >= MAX_DEPTH) return '[deep]';
  if (Array.isArray(value)) return value.map((v) => maskForLog(v, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        NAME_KEY.test(key) ? '[name]' : maskForLog(v, depth + 1),
      ]),
    );
  }
  return undefined;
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
    // "Slip is valid": what Slip2Go returns when every checkCondition passes
    case '200200':
      // Without a bank reference we cannot catch slip reuse, so the Host decides
      return transRef
        ? result('passed', 'Verified by bank')
        : result('needs_host_review', 'No bank reference returned', false);
    case '200401':
      return result('mismatch', 'Paid to a different PromptPay than your QR');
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

export interface Slip2GoRequest {
  url: string;
  headers: Record<string, string>;
  body: string;
}

// `body` is null when the reply is not JSON
export interface Slip2GoReply {
  status: number;
  body: unknown;
}

// Lets a canned transport build a reply that depends on the booking
export interface Slip2GoRequestContext {
  bookingId: string;
  slipPath: string;
}

// Rejects when the request cannot be completed (network error, timeout)
export type Slip2GoTransport = (
  request: Slip2GoRequest,
  context: Slip2GoRequestContext,
) => Promise<Slip2GoReply>;

export function fetchTransport(
  doFetch: typeof fetch = fetch,
): Slip2GoTransport {
  return async (request) => {
    // Called as a plain function: Workers throws "Illegal invocation" for this.doFetch(...) when it is the global fetch.
    const response = await doFetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return { status: response.status, body };
  };
}

export class Slip2GoVerifier implements PaymentVerifier {
  readonly provider = 'slip2go';

  constructor(
    private readonly apiUrl: string,
    private readonly secretKey: string,
    private readonly transport: Slip2GoTransport,
  ) {}

  async verify(
    booking: VerifiableBooking,
    slip: SlipSource,
  ): Promise<VerifyOutcome> {
    const receiver = receiverCondition({
      type: booking.promptpayTargetType,
      target: booking.promptpayTarget,
    });

    const { base64, mimeType } = await slip.load();
    let reply: Slip2GoReply;
    try {
      reply = await this.transport(
        {
          url: `${this.apiUrl.replace(/\/+$/, '')}/api/verify-slip/qr-base64/info`,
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
        },
        { bookingId: booking.id, slipPath: slip.path },
      );
    } catch (error) {
      log('warn', 'slip2go request failed', errorFields(error));
      return {
        kind: 'retry',
        rawCode: 'network',
        reason: 'Slip2Go unreachable',
      };
    }

    const body = reply.body as { code?: unknown; data?: unknown } | null;
    const code = typeof body?.code === 'string' ? body.code : null;
    if (!code) {
      return reply.status >= 500 || reply.status === 429
        ? {
            kind: 'retry',
            rawCode: String(reply.status),
            reason: `Slip2Go HTTP ${reply.status}`,
          }
        : mapSlip2GoResponse(String(reply.status), null, booking);
    }
    const outcome = mapSlip2GoResponse(code, body?.data, booking);
    // What Slip2Go read from the bank record, to compare against the receiver we sent (#336)
    log('info', 'slip2go receiver', {
      code,
      sent: maskForLog(receiver),
      receiver: maskForLog(
        body?.data && typeof body.data === 'object'
          ? (body.data as { receiver?: unknown }).receiver
          : undefined,
      ),
    });
    if (
      !receiver &&
      outcome.kind === 'result' &&
      outcome.result.status === 'passed'
    ) {
      // Without a receiver check a pass proves nothing about who was paid, so the Host decides
      return {
        kind: 'result',
        result: {
          ...outcome.result,
          status: 'needs_host_review',
          reason:
            booking.promptpayTargetType === 'biller' ? SHOP_QR : QR_UNREADABLE,
        },
      };
    }
    return outcome;
  }
}
