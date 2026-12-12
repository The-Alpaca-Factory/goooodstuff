import { describe, expect, it } from 'vitest';
import { crc16, parseSlipQr } from '../../src/utils/slipQr';

const TRANS_REF = '014242082547BPM04988';

function slipBody(options: { api?: string; country?: string } = {}): string {
  const sub = `0006${options.api ?? '000001'}0103004${`0220${TRANS_REF}`}`;
  return `00${String(sub.length).padStart(2, '0')}${sub}5102${options.country ?? 'TH'}9104`;
}

function withCrc(body: string): string {
  return `${body}${crc16(body)}`;
}

describe('crc16', () => {
  it('matches the CRC-16/CCITT-FALSE check value', () => {
    expect(crc16('123456789')).toBe('29B1');
  });
});

describe('parseSlipQr', () => {
  it('builds the documented example shape', () => {
    expect(slipBody()).toBe(
      '0041000600000101030040220014242082547BPM049885102TH9104',
    );
  });

  it('reads the transRef and sending bank of a valid slip QR', () => {
    expect(parseSlipQr(withCrc(slipBody()))).toEqual({
      transRef: TRANS_REF,
      sendingBank: '004',
    });
  });

  it('ignores surrounding whitespace and a lowercase CRC', () => {
    const body = slipBody();
    const qr = `\n ${body}${crc16(body).toLowerCase()} `;
    expect(parseSlipQr(qr)?.transRef).toBe(TRANS_REF);
  });

  it('rejects a wrong CRC', () => {
    expect(parseSlipQr(`${slipBody()}0000`)).toBeNull();
  });

  it('rejects a QR without the TH country tag', () => {
    expect(parseSlipQr(withCrc(slipBody({ country: 'US' })))).toBeNull();
  });

  it('rejects another API id', () => {
    expect(parseSlipQr(withCrc(slipBody({ api: '000002' })))).toBeNull();
  });

  it('rejects text that is not a slip QR', () => {
    expect(parseSlipQr('https://example.com')).toBeNull();
    expect(parseSlipQr('')).toBeNull();
  });

  it('rejects a tag whose length runs past the payload', () => {
    expect(
      parseSlipQr(withCrc('0099000100519104'.slice(0, 12) + '9104')),
    ).toBeNull();
  });
});
