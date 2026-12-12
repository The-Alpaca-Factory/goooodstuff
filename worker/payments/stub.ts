import {
  type PaymentVerifier,
  type SlipSource,
  type VerifiableBooking,
  type VerifyOutcome,
} from './verifier';
import { mapSlip2GoResponse } from './slip2go';

const STUB_PATH = /stub-(\d{6})(?:-ref-([a-z0-9]+))?/;

// Local and E2E only: the code comes from the request header, else from the slip file name (stub-200402.jpg).
// It never calls Slip2Go and defaults to 200000.
export class StubVerifier implements PaymentVerifier {
  readonly provider = 'slip2go';

  constructor(private readonly headerCode: string | null = null) {}

  async verify(
    booking: VerifiableBooking,
    slip: SlipSource,
  ): Promise<VerifyOutcome> {
    const fromPath = STUB_PATH.exec(slip.path);
    const code =
      this.headerCode && /^\d{6}$/.test(this.headerCode)
        ? this.headerCode
        : (fromPath?.[1] ?? '200000');
    const ref = fromPath?.[2] ? `STUB${fromPath[2]}` : `STUB${booking.id}`;
    const amount =
      code === '200402' ? Math.max(1, booking.total - 100) : booking.total;
    return mapSlip2GoResponse(code, { transRef: ref, amount }, booking);
  }
}
