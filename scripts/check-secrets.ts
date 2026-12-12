import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const JWT = /eyJ[A-Za-z0-9_-]{5,}\.([A-Za-z0-9_-]{5,})\.[A-Za-z0-9_-]+/g;
const TOKENS: Array<[string, RegExp]> = [
  ['an sk_ secret key', /\bsk_(?:live_|test_)?[A-Za-z0-9]{20,}/],
  ['a Sentry auth token (sntrys_)', /\bsntrys_[A-Za-z0-9+/=_-]{16,}/],
  ['a Supabase secret key (sb_secret_)', /\bsb_secret_[A-Za-z0-9_-]{16,}/],
  ['a private key block', /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/],
];

function isServiceRoleJwt(payload: string): boolean {
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return claims?.role === 'service_role';
  } catch {
    return false;
  }
}

// Findings name the kind of secret, never the value: they end up in public CI logs.
export function findSecrets(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(JWT)) {
    if (isServiceRoleJwt(match[1])) {
      found.push('a service_role JWT');
      break;
    }
  }
  for (const [label, pattern] of TOKENS) {
    if (pattern.test(text)) found.push(label);
  }
  return found;
}

export function checkEnv(env: Record<string, string | undefined>): string[] {
  return Object.entries(env).flatMap(([key, value]) =>
    key.startsWith('VITE_') && value
      ? findSecrets(value).map((label) => `${key} contains ${label}.`)
      : [],
  );
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? listFiles(join(dir, entry.name))
      : [join(dir, entry.name)],
  );
}

export function checkDist(dir: string): string[] {
  return listFiles(dir).flatMap((file) =>
    findSecrets(readFileSync(file, 'latin1')).map(
      (label) => `${file} contains ${label}.`,
    ),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = [
    ...checkEnv(process.env),
    ...checkDist(process.argv[2] ?? 'dist'),
  ];
  for (const error of errors) console.error(`::error::${error}`);
  if (errors.length > 0) process.exit(1);
  console.log('No secrets found in dist/ or VITE_* values.');
}
