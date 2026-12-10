import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { readBearerToken, verifyAccessToken } from '../../../worker/auth';

const URL_BASE = 'https://proj.supabase.co';
let keySet: ReturnType<typeof createLocalJWKSet>;
let privateKey: CryptoKey;
let otherPrivateKey: CryptoKey;

async function sign(
  options: {
    key?: CryptoKey;
    sub?: string;
    iss?: string;
    aud?: string;
    exp?: string;
  } = {},
) {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject(options.sub ?? 'user-1')
    .setIssuer(options.iss ?? `${URL_BASE}/auth/v1`)
    .setAudience(options.aud ?? 'authenticated')
    .setIssuedAt()
    .setExpirationTime(options.exp ?? '1h')
    .sign(options.key ?? privateKey);
}

beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  privateKey = pair.privateKey;
  otherPrivateKey = (await generateKeyPair('ES256')).privateKey;
  keySet = createLocalJWKSet({
    keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256' }],
  });
});

describe('verifyAccessToken', () => {
  it('returns the user id for a valid token', async () => {
    expect(await verifyAccessToken(await sign(), URL_BASE, keySet)).toBe(
      'user-1',
    );
  });

  it('rejects a token signed by another key', async () => {
    const token = await sign({ key: otherPrivateKey });
    expect(await verifyAccessToken(token, URL_BASE, keySet)).toBeNull();
  });

  it('rejects an expired token', async () => {
    const token = await sign({ exp: '-1h' });
    expect(await verifyAccessToken(token, URL_BASE, keySet)).toBeNull();
  });

  it('rejects a token from another issuer', async () => {
    const token = await sign({ iss: 'https://evil.supabase.co/auth/v1' });
    expect(await verifyAccessToken(token, URL_BASE, keySet)).toBeNull();
  });

  it('rejects a token with the wrong audience, such as the anon role', async () => {
    const token = await sign({ aud: 'anon' });
    expect(await verifyAccessToken(token, URL_BASE, keySet)).toBeNull();
  });

  it('rejects garbage', async () => {
    expect(await verifyAccessToken('not-a-jwt', URL_BASE, keySet)).toBeNull();
  });
});

describe('readBearerToken', () => {
  it('reads a bearer token', () => {
    const req = new Request('https://x.test', {
      headers: { Authorization: 'Bearer abc' },
    });
    expect(readBearerToken(req)).toBe('abc');
  });

  it('returns null without the header or the Bearer scheme', () => {
    expect(readBearerToken(new Request('https://x.test'))).toBeNull();
    const basic = new Request('https://x.test', {
      headers: { Authorization: 'Basic abc' },
    });
    expect(readBearerToken(basic)).toBeNull();
  });
});
