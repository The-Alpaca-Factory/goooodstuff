import { describe, expect, it } from 'vitest';
import { checkDeployEnv } from '../../scripts/check-deploy-env.ts';

const DEV = 'xjeajscouihnnsoytfkd';
const PROD = 'abcdefghijklmnopqrst';

function anonKey(ref: string) {
  const payload = Buffer.from(JSON.stringify({ ref, role: 'anon' })).toString('base64url');
  return `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
}

const devEnv = {
  SUPABASE_PROJECT_REF: DEV,
  VITE_SUPABASE_URL: `https://${DEV}.supabase.co`,
  VITE_SUPABASE_ANON_KEY: anonKey(DEV),
  SUPABASE_DB_URL: `postgresql://postgres.${DEV}:p%40ss@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`,
};

describe('checkDeployEnv', () => {
  it('passes when every value points at the same project', () => {
    expect(checkDeployEnv(devEnv)).toEqual([]);
  });

  it('accepts a direct database URL', () => {
    expect(
      checkDeployEnv({
        ...devEnv,
        SUPABASE_DB_URL: `postgresql://postgres:pw@db.${DEV}.supabase.co:5432/postgres`,
      }),
    ).toEqual([]);
  });

  it('accepts a publishable key that carries no project ref', () => {
    expect(
      checkDeployEnv({ ...devEnv, VITE_SUPABASE_ANON_KEY: 'sb_publishable_abc123' }),
    ).toEqual([]);
  });

  it('skips the database URL when the run applies no migrations', () => {
    const previewEnv = { ...devEnv, SUPABASE_DB_URL: undefined };
    expect(checkDeployEnv(previewEnv, { requireDbUrl: false })).toEqual([]);
    expect(checkDeployEnv({}, { requireDbUrl: false })).toHaveLength(3);
  });

  it('reports every missing value', () => {
    expect(checkDeployEnv({})).toHaveLength(4);
  });

  it('fails when the frontend URL points at another project', () => {
    expect(
      checkDeployEnv({ ...devEnv, VITE_SUPABASE_URL: `https://${PROD}.supabase.co` }),
    ).toEqual(['VITE_SUPABASE_URL does not point at SUPABASE_PROJECT_REF.']);
  });

  it('fails when the anon key belongs to another project', () => {
    expect(checkDeployEnv({ ...devEnv, VITE_SUPABASE_ANON_KEY: anonKey(PROD) })).toEqual([
      'VITE_SUPABASE_ANON_KEY belongs to a different project.',
    ]);
  });

  it('fails when the database URL points at another project', () => {
    expect(
      checkDeployEnv({
        ...devEnv,
        SUPABASE_DB_URL: `postgresql://postgres.${PROD}:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`,
      }),
    ).toEqual(['SUPABASE_DB_URL does not point at SUPABASE_PROJECT_REF.']);
  });

  it('never echoes a secret value in its errors', () => {
    const errors = checkDeployEnv({ ...devEnv, SUPABASE_DB_URL: 'postgresql://user:hunter2@example.com/db' });
    expect(errors.join(' ')).not.toContain('hunter2');
  });
});
