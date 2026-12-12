import { describe, expect, it } from 'vitest';
import { scrubDeep, scrubText } from '../../src/utils/scrubPii';

describe('scrubText', () => {
  it('removes email addresses, also URL-encoded', () => {
    expect(scrubText('failed for jane.doe+x@example.co.th now')).toBe(
      'failed for [redacted] now',
    );
    expect(scrubText('/login?email=jane%40example.com&x=1')).toBe(
      '/login?email=[redacted]&x=1',
    );
  });

  it.each([
    '081-234-5678',
    '0812345678',
    '081 234 5678',
    '02-123-4567',
    '+66812345678',
    '+66 81 234 5678',
    '+66-81-234-5678',
    '+66 2 123 4567',
    '66812345678',
  ])('removes the Thai phone number %s', (phone) => {
    expect(scrubText(`call ${phone} today`)).toBe('call [redacted] today');
  });

  it('keeps other text, numbers and ids', () => {
    const text =
      'Booking 123e4567-e89b-12d3-a456-426614174000 costs 1500 THB at 10:30, code 20260101';
    expect(scrubText(text)).toBe(text);
  });
});

describe('scrubText limits', () => {
  it('scrubs a 50k-character string quickly', () => {
    const long = 'a'.repeat(50_000);
    const start = performance.now();
    const out = scrubText(long);
    expect(performance.now() - start).toBeLessThan(50);
    expect(out.length).toBeLessThanOrEqual(2000);
  });

  it('stays fast on adversarial long inputs', () => {
    for (const unit of ['eyJ', '/', 'Bearer ', '"access_token":"', 'a@']) {
      const start = performance.now();
      scrubText(unit.repeat(Math.ceil(50_000 / unit.length)));
      expect(performance.now() - start).toBeLessThan(100);
    }
  });

  it('does not leak a JWT that straddles the cut point', () => {
    for (const cut of [1990, 1999, 2000, 2003]) {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.SECRETPAYLOAD123.SECRETSIG456';
      const text = 'x'.repeat(cut) + jwt + ' tail'.repeat(50);
      const out = scrubText(text);
      expect(out).not.toMatch(/SECRET|eyJh|PAYLOAD|SIG456/);
    }
  });

  it('does not leak a JSON token field that straddles the cut point', () => {
    for (const cut of [1980, 1990, 1999, 2005, 2015]) {
      const text =
        'x'.repeat(cut) + '"refresh_token":"SECRETVALUE999"' + ' y'.repeat(100);
      expect(scrubText(text)).not.toMatch(/SECRET|VALUE999/);
    }
  });

  it('does not leak the start of an email at the cut point', () => {
    const out = scrubText(' '.repeat(1990) + 'jane.doe@example.com');
    expect(out).not.toContain('jane');
  });

  it('redacts an email nested 20 levels deep', () => {
    let nested: unknown = { value: 'mail a@b.com' };
    for (let i = 0; i < 20; i++) nested = { next: nested };
    expect(JSON.stringify(scrubDeep(nested))).not.toContain('a@b.com');
  });
});

describe('auth tokens in text', () => {
  it('redacts token params in any letter case', () => {
    expect(scrubText('?Access_Token=aaa&CODE=bbb')).toBe(
      '?Access_Token=[redacted]&CODE=[redacted]',
    );
  });

  it('redacts JWTs', () => {
    expect(scrubText('got eyJhbGciOi.eyJzdWIiOiIx.sig_-9 here')).toBe(
      'got [redacted] here',
    );
  });

  it('redacts Bearer tokens', () => {
    expect(scrubText('Authorization: Bearer abc.def-123')).toBe(
      'Authorization: [redacted]',
    );
  });

  it('redacts JSON token fields', () => {
    expect(
      scrubText('{"access_token":"aaa","refresh_token": "bbb","ok":"yes"}'),
    ).toBe('{[redacted],[redacted],"ok":"yes"}');
  });

  it('keeps normal text', () => {
    const text = 'The bearer of news left; token count 5; code review done';
    expect(scrubText(text)).toBe(text);
  });
});

describe('auth tokens in URLs', () => {
  it('strips the fragment and redacts token params', () => {
    expect(
      scrubText(
        'https://x.test/auth/callback#access_token=aaa&refresh_token=bbb&provider_token=ccc',
      ),
    ).toBe('https://x.test/auth/callback');
    expect(scrubText('/auth/callback#access_token=aaa&type=signup')).toBe(
      '/auth/callback',
    );
    expect(scrubText('access_token=aaa&refresh_token=bbb')).toBe(
      'access_token=[redacted]&refresh_token=[redacted]',
    );
  });

  it('redacts code, token and token_hash in the query and keeps other params', () => {
    expect(
      scrubText('https://x.test/cb?code=abc&token=t1&token_hash=h1&next=/home'),
    ).toBe(
      'https://x.test/cb?code=[redacted]&token=[redacted]&token_hash=[redacted]&next=/home',
    );
    expect(scrubText('error_code=400 and decode=1')).toBe(
      'error_code=400 and decode=1',
    );
  });

  it('cleans nested exception payloads', () => {
    const out = scrubDeep({
      $current_url: 'https://x.test/cb?code=abc#access_token=aaa',
      $exception_list: [
        { type: 'Error', value: 'bad mail a@b.com', frames: [{ line: 3 }] },
      ],
    });
    expect(out).toEqual({
      $current_url: 'https://x.test/cb?code=[redacted]',
      $exception_list: [
        { type: 'Error', value: 'bad mail [redacted]', frames: [{ line: 3 }] },
      ],
    });
  });
});
