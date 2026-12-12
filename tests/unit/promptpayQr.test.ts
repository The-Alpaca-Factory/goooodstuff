import { describe, expect, it } from 'vitest';
import {
  describePromptPayTarget,
  promptPayIdMirror,
  parsePromptPayQr,
} from '../../src/utils/promptpayQr';
import { crc16 } from '../../src/utils/slipQr';

function tlv(tag: string, value: string): string {
  return `${tag}${String(new TextEncoder().encode(value).length).padStart(2, '0')}${value}`;
}

function qr(
  options: {
    account?: string;
    extra?: string;
    initiation?: string;
    country?: string;
  } = {},
): string {
  const body =
    tlv('00', '01') +
    tlv('01', options.initiation ?? '11') +
    (options.account ?? '') +
    (options.extra ?? '') +
    tlv('58', options.country ?? 'TH') +
    tlv('53', '764') +
    '6304';
  return `${body}${crc16(body)}`;
}

const merchant = (sub: string, value: string) =>
  tlv('29', tlv('00', 'A000000677010111') + tlv(sub, value));

describe('parsePromptPayQr', () => {
  it('reads a mobile number and normalises 0066 to 0', () => {
    expect(
      parsePromptPayQr(qr({ account: merchant('01', '0066812345678') })),
    ).toEqual({ type: 'phone', target: '0812345678' });
  });

  it('reads a national ID', () => {
    expect(
      parsePromptPayQr(qr({ account: merchant('02', '1234567890123') })),
    ).toEqual({ type: 'national_id', target: '1234567890123' });
  });

  it('reads an e-wallet ID (the dev bug shape)', () => {
    expect(
      parsePromptPayQr(qr({ account: merchant('03', '004990000000123') })),
    ).toEqual({ type: 'ewallet', target: '004990000000123' });
  });

  it('reads a biller ID from a tag 30 bill payment QR', () => {
    const account = tlv(
      '30',
      tlv('00', 'A000000677010112') + tlv('01', '010753600031501'),
    );
    expect(parsePromptPayQr(qr({ account }))).toEqual({
      type: 'biller',
      target: '010753600031501',
    });
  });

  it('accepts tags in any order', () => {
    const body =
      tlv('58', 'TH') +
      merchant('03', '004990000000123') +
      tlv('01', '11') +
      tlv('00', '01') +
      '6304';
    expect(parsePromptPayQr(`${body}${crc16(body)}`)).toMatchObject({
      type: 'ewallet',
    });
  });

  it('reads a QR with a Thai merchant name (CRC over UTF-8 bytes)', () => {
    expect(
      parsePromptPayQr(
        qr({
          account: merchant('03', '004990000000123'),
          extra: tlv('59', 'ร้านทดสอบ'),
        }),
      ),
    ).toEqual({ type: 'ewallet', target: '004990000000123' });
  });

  it('rejects a fixed amount', () => {
    expect(
      parsePromptPayQr(
        qr({
          account: merchant('01', '0066812345678'),
          extra: tlv('54', '500.00'),
        }),
      ),
    ).toEqual({ error: 'fixed_amount' });
  });

  it('rejects a dynamic QR', () => {
    expect(
      parsePromptPayQr(
        qr({ account: merchant('01', '0066812345678'), initiation: '12' }),
      ),
    ).toEqual({ error: 'dynamic' });
  });

  it('rejects a bad CRC', () => {
    const good = qr({ account: merchant('01', '0066812345678') });
    expect(parsePromptPayQr(`${good.slice(0, -4)}0000`)).toEqual({
      error: 'bad_crc',
    });
  });

  it('rejects text that is not a PromptPay QR', () => {
    expect(parsePromptPayQr('https://example.com')).toEqual({
      error: 'not_promptpay',
    });
    expect(parsePromptPayQr('')).toEqual({ error: 'not_promptpay' });
    expect(parsePromptPayQr(qr({ account: merchant('03', '123') }))).toEqual({
      error: 'not_promptpay',
    });
    expect(
      parsePromptPayQr(
        qr({ account: merchant('01', '0066812345678'), country: 'US' }),
      ),
    ).toEqual({ error: 'not_promptpay' });
  });
});

describe('describePromptPayTarget', () => {
  it('masks the middle of the target', () => {
    expect(
      describePromptPayTarget({ type: 'ewallet', target: '004990000000855' }),
    ).toBe('This QR pays e-wallet 004…855');
    expect(
      describePromptPayTarget({ type: 'phone', target: '0941234744' }),
    ).toBe('This QR pays phone 094…744');
    expect(describePromptPayTarget({ type: 'biller', target: '1' })).toBe(
      'Shop QR: bookings paid to it will need your review.',
    );
  });
});

describe('promptPayIdMirror', () => {
  it('mirrors an account target and never a biller', () => {
    expect(promptPayIdMirror({ type: 'phone', target: '0941234744' })).toBe(
      '0941234744',
    );
    expect(
      promptPayIdMirror({ type: 'ewallet', target: '004990000000855' }),
    ).toBe('004990000000855');
    expect(
      promptPayIdMirror({ type: 'biller', target: '010753600031501' }),
    ).toBeNull();
  });
});
