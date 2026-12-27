import type { PromptPayTarget } from '../../shared/types';
import { crc16, parseTlv } from './slipQr';

export type { PromptPayTarget, PromptPayTargetType } from '../../shared/types';

export type PromptPayQrError =
  | 'fixed_amount'
  | 'dynamic'
  | 'not_promptpay'
  | 'bad_crc';

const MERCHANT_AID = 'A000000677010111';
const BILLER_AID = 'A000000677010112';

// Reads the receiver of a Thai Static PromptPay QR (EMVCo). Pure, so the browser and the backfill script share it.
export function parsePromptPayQr(
  payload: string,
): PromptPayTarget | { error: PromptPayQrError } {
  const text = payload.trim();
  if (text.length < 12 || text.slice(-8, -4) !== '6304') {
    return { error: 'not_promptpay' };
  }
  if (crc16(text.slice(0, -4)) !== text.slice(-4).toUpperCase()) {
    return { error: 'bad_crc' };
  }

  const fields = parseTlv(text);
  if (!fields || fields.get('58') !== 'TH') return { error: 'not_promptpay' };
  if (fields.get('01') === '12') return { error: 'dynamic' };
  if (fields.has('54')) return { error: 'fixed_amount' };

  const merchant = parseTlv(fields.get('29') ?? '');
  if (merchant?.get('00') === MERCHANT_AID) {
    const mobile = /^0066(\d{9})$/.exec(merchant.get('01') ?? '');
    if (mobile) return { type: 'phone', target: `0${mobile[1]}` };
    const nationalId = merchant.get('02') ?? '';
    if (/^\d{13}$/.test(nationalId)) {
      return { type: 'national_id', target: nationalId };
    }
    const ewallet = merchant.get('03') ?? '';
    if (/^\d{15}$/.test(ewallet)) return { type: 'ewallet', target: ewallet };
    return { error: 'not_promptpay' };
  }

  const biller = parseTlv(fields.get('30') ?? '');
  const billerId = biller?.get('01') ?? '';
  if (biller?.get('00') === BILLER_AID && billerId && billerId.length <= 20) {
    return { type: 'biller', target: billerId };
  }
  return { error: 'not_promptpay' };
}

export function describePromptPayTarget({ type, target }: PromptPayTarget) {
  if (type === 'biller') {
    return 'Shop QR: bookings paid to it will need your review.';
  }
  const masked = `${target.slice(0, 3)}…${target.slice(-3)}`;
  const label =
    type === 'phone'
      ? 'phone'
      : type === 'ewallet'
        ? 'e-wallet'
        : 'national ID';
  return `This QR pays ${label} ${masked}`;
}

// What goes in the old promptpay_id column. A shop biller ID is not an account a Guest can pay, so it is never mirrored.
export function promptPayIdMirror({ type, target }: PromptPayTarget) {
  return type === 'biller' ? null : target;
}
