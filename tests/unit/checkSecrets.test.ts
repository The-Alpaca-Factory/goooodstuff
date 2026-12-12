import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkDist,
  checkEnv,
  findSecrets,
} from '../../scripts/check-secrets.ts';

function jwt(claims: object) {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part(claims)}.c2lnbmF0dXJlLXZhbHVl`;
}

const anonKey = jwt({
  iss: 'supabase',
  ref: 'abcdefghijklmnopqrst',
  role: 'anon',
});
const serviceKey = jwt({ iss: 'supabase', role: 'service_role' });

describe('findSecrets', () => {
  it('flags a service_role JWT', () => {
    expect(findSecrets(`key="${serviceKey}"`)).toEqual(['a service_role JWT']);
  });

  it('passes the public anon key', () => {
    expect(findSecrets(`key="${anonKey}"`)).toEqual([]);
  });

  it('flags an sk_ token', () => {
    expect(findSecrets('x="sk_live_' + 'a1B2c3D4e5F6g7H8i9J0k1L2"')).toEqual([
      'an sk_ secret key',
    ]);
  });

  it('flags an sntrys_ token', () => {
    expect(findSecrets('x="sntrys_' + 'eyJpYXQiOjE2OTk5OTk5OTl9"')).toEqual([
      'a Sentry auth token (sntrys_)',
    ]);
  });

  it('flags a private key block', () => {
    expect(findSecrets('-----BEGIN RSA PRIVATE KEY-----\nMIIE')).toEqual([
      'a private key block',
    ]);
    expect(findSecrets('-----BEGIN PRIVATE KEY-----')).toEqual([
      'a private key block',
    ]);
  });

  it('ignores ordinary code and short sk_ names', () => {
    expect(findSecrets('const task_id = sk_id; ask_for_help()')).toEqual([]);
  });

  it('never returns the secret value', () => {
    expect(JSON.stringify(findSecrets(serviceKey))).not.toContain(serviceKey);
  });
});

describe('checkEnv', () => {
  it('flags a secret in a VITE_ value and names the variable only', () => {
    const errors = checkEnv({ VITE_SUPABASE_ANON_KEY: serviceKey });
    expect(errors).toEqual([
      'VITE_SUPABASE_ANON_KEY contains a service_role JWT.',
    ]);
  });

  it('passes the anon key and ignores non-VITE_ variables', () => {
    expect(
      checkEnv({
        VITE_SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: serviceKey,
      }),
    ).toEqual([]);
  });
});

describe('checkDist', () => {
  function distWith(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'check-secrets-'));
    mkdirSync(join(dir, 'assets'));
    for (const [name, body] of Object.entries(files)) {
      writeFileSync(join(dir, name), body);
    }
    return dir;
  }

  it('flags a secret in a nested file', () => {
    const dir = distWith({ 'assets/index.js': `k="${serviceKey}"` });
    expect(checkDist(dir)).toEqual([
      `${join(dir, 'assets/index.js')} contains a service_role JWT.`,
    ]);
  });

  it('passes a build that only holds the anon key', () => {
    const dir = distWith({
      'assets/index.js': `k="${anonKey}"`,
      'index.html': '<html></html>',
    });
    expect(checkDist(dir)).toEqual([]);
  });
});
