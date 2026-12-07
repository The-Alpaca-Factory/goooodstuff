import { fileURLToPath } from 'node:url';

export type DeployEnv = Partial<
  Record<
    | 'SUPABASE_PROJECT_REF'
    | 'VITE_SUPABASE_URL'
    | 'VITE_SUPABASE_ANON_KEY'
    | 'SUPABASE_DB_URL',
    string
  >
>;

function jwtRef(token: string): string | undefined {
  const payload = token.split('.')[1];
  if (!payload) return undefined;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof claims.ref === 'string' ? claims.ref : undefined;
  } catch {
    return undefined;
  }
}

function dbUrlRef(dbUrl: string): string | undefined {
  try {
    const url = new URL(dbUrl);
    const direct = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(url.hostname);
    if (direct) return direct[1];
    const pooler = /^postgres\.([a-z0-9]+)$/.exec(decodeURIComponent(url.username));
    return pooler?.[1];
  } catch {
    return undefined;
  }
}

// Errors never include values: they end up in public CI logs.
export function checkDeployEnv(
  env: DeployEnv,
  { requireDbUrl = true }: { requireDbUrl?: boolean } = {},
): string[] {
  const required = ['SUPABASE_PROJECT_REF', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] as const;
  const missing = [...required, ...(requireDbUrl ? (['SUPABASE_DB_URL'] as const) : [])].filter(
    (key) => !env[key]?.trim(),
  );
  if (missing.length > 0) return missing.map((key) => `${key} is not set.`);

  const ref = env.SUPABASE_PROJECT_REF!.trim();
  const errors: string[] = [];

  let host: string | undefined;
  try {
    host = new URL(env.VITE_SUPABASE_URL!.trim()).hostname;
  } catch {
    host = undefined;
  }
  if (host !== `${ref}.supabase.co`) {
    errors.push('VITE_SUPABASE_URL does not point at SUPABASE_PROJECT_REF.');
  }

  const anonRef = jwtRef(env.VITE_SUPABASE_ANON_KEY!.trim());
  if (anonRef !== undefined && anonRef !== ref) {
    errors.push('VITE_SUPABASE_ANON_KEY belongs to a different project.');
  }

  if (requireDbUrl && dbUrlRef(env.SUPABASE_DB_URL!.trim()) !== ref) {
    errors.push('SUPABASE_DB_URL does not point at SUPABASE_PROJECT_REF.');
  }

  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = checkDeployEnv(process.env, { requireDbUrl: !process.argv.includes('--no-db') });
  for (const error of errors) console.error(`::error::${error}`);
  if (errors.length > 0) process.exit(1);
  console.log('Deploy environment points at one Supabase project.');
}
