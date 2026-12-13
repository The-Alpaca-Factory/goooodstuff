import {
  type Slip2GoReply,
  type Slip2GoRequest,
  type Slip2GoRequestContext,
  type Slip2GoTransport,
} from './slip2go';

const STUB_PATH = /stub-(\d{6})(?:-ref-([a-z0-9]+))?/;

// Replies written from the Slip2Go docs and the code table in slip2go.ts. They hold no real personal data.
const MESSAGES: Record<string, string> = {
  '200000': 'Slip is valid.',
  '200200': 'Slip is valid.',
  '200401': 'Receiver account does not match.',
  '200402': 'Amount does not match.',
  '200403': 'Slip date is before the allowed date.',
  '200404': 'Slip not found.',
  '200500': 'Slip is fraud.',
  '200501': 'Slip is duplicated.',
  '200502': 'Slip is being processed.',
  '429000': 'Too many requests.',
  '500500': 'Internal server error.',
  '500503': 'Service unavailable.',
  '401004': 'Package expired.',
  '401005': 'Out of tokens.',
  '401006': 'Out of credit.',
};

const RECEIVER = {
  account: {
    name: { th: 'ผู้รับ ทดสอบ', en: 'TEST RECEIVER' },
    bank: { type: '01004', account: 'xxx-x-x0000-x' },
  },
};

function requestedAmount(request: Slip2GoRequest): number {
  const parsed = JSON.parse(request.body) as {
    payload?: { checkCondition?: { checkAmount?: { amount?: unknown } } };
  };
  const amount = parsed.payload?.checkCondition?.checkAmount?.amount;
  return typeof amount === 'number' ? amount : 0;
}

// Local and E2E only: replays a recorded Slip2Go reply, so the real verifier code runs. It never calls Slip2Go.
// The code comes from the request header, else from the slip file name (stub-200402.jpg), else 200000.
export function cannedTransport(
  headerCode: string | null = null,
): Slip2GoTransport {
  return async (
    request: Slip2GoRequest,
    context: Slip2GoRequestContext,
  ): Promise<Slip2GoReply> => {
    const fromPath = STUB_PATH.exec(context.slipPath);
    const code =
      headerCode && /^\d{6}$/.test(headerCode)
        ? headerCode
        : (fromPath?.[1] ?? '200000');
    const ref = fromPath?.[2]
      ? `STUB${fromPath[2]}`
      : `STUB${context.bookingId}`;
    const total = requestedAmount(request);
    const amount = code === '200402' ? Math.max(1, total - 100) : total;
    return {
      status: Number(code.slice(0, 3)),
      body: {
        code,
        message: MESSAGES[code] ?? 'Recorded reply.',
        data: { transRef: ref, amount, receiver: RECEIVER },
      },
    };
  };
}
