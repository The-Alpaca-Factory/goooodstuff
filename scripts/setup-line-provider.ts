// #754: create or update the `custom:line` sign-in provider on one Supabase project. Safe to run again.
// OAuth2, not OIDC: see docs/adr/0022-line-sign-in-through-custom-oauth2-provider.md
import {
  createClient,
  type CreateCustomProviderParams,
  type SupabaseClient,
} from '@supabase/supabase-js';

export const IDENTIFIER = 'custom:line';

const REQUIRED = [
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'LINE_CHANNEL_ID',
  'LINE_CHANNEL_SECRET',
] as const;

export type LineEnv = Record<(typeof REQUIRED)[number], string>;

export function readEnv(env: Partial<Record<string, string>>): LineEnv {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length > 0) throw new Error(`Set ${missing.join(', ')}.`);
  return Object.fromEntries(
    REQUIRED.map((name) => [name, env[name]!.trim()]),
  ) as LineEnv;
}

export function lineProvider(
  clientId: string,
  clientSecret: string,
): CreateCustomProviderParams {
  return {
    provider_type: 'oauth2',
    identifier: IDENTIFIER,
    name: 'LINE',
    client_id: clientId,
    client_secret: clientSecret,
    authorization_url: 'https://access.line.me/oauth2/v2.1/authorize',
    token_url: 'https://api.line.me/oauth2/v2.1/token',
    userinfo_url: 'https://api.line.me/oauth2/v2.1/userinfo',
    scopes: ['openid', 'profile'],
    email_optional: true,
    pkce_enabled: true,
    enabled: true,
  };
}

export async function setUpLineProvider(
  db: SupabaseClient,
  clientId: string,
  clientSecret: string,
): Promise<'Created' | 'Updated'> {
  const providers = db.auth.admin.customProviders;
  const list = await providers.listProviders();
  if (list.error) {
    throw new Error(
      `list providers: HTTP ${list.error.status} ${list.error.message}`,
    );
  }
  const params = lineProvider(clientId, clientSecret);
  const current = list.data.providers.find(
    (provider) => provider.identifier === IDENTIFIER,
  );
  if (current && current.provider_type !== 'oauth2') {
    throw new Error(
      `${IDENTIFIER} is an ${current.provider_type} provider, not oauth2. Delete it, then run this again.`,
    );
  }
  const exists = Boolean(current);
  let error;
  if (exists) {
    // An update ignores type and identifier, so they are not sent
    const { provider_type: _type, identifier: _id, ...changes } = params;
    ({ error } = await providers.updateProvider(IDENTIFIER, changes));
  } else {
    ({ error } = await providers.createProvider(params));
  }
  if (error) {
    throw new Error(
      `${exists ? 'update' : 'create'} ${IDENTIFIER}: HTTP ${error.status} ${error.message}`,
    );
  }
  return exists ? 'Updated' : 'Created';
}

// A server message can echo the request, and the request holds both secrets
export function withoutSecrets(message: string, secrets: string[]): string {
  return secrets
    .filter(Boolean)
    .reduce((text, secret) => text.replaceAll(secret, '<secret>'), message);
}

export async function run(
  env: Partial<Record<string, string>>,
  fetchImpl?: typeof fetch,
): Promise<string> {
  const values = readEnv(env);
  const db = createClient(
    values.SUPABASE_URL,
    values.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: { persistSession: false },
      global: { fetch: fetchImpl },
    },
  );
  try {
    const action = await setUpLineProvider(
      db,
      values.LINE_CHANNEL_ID,
      values.LINE_CHANNEL_SECRET,
    );
    return `${action} ${IDENTIFIER} on ${new URL(values.SUPABASE_URL).host}`;
  } catch (error) {
    throw new Error(
      withoutSecrets(error instanceof Error ? error.message : String(error), [
        values.LINE_CHANNEL_SECRET,
        values.SUPABASE_SERVICE_ROLE_KEY,
      ]),
    );
  }
}

// Importing this file runs nothing
if (process.argv[1]?.endsWith('setup-line-provider.ts')) {
  run(process.env)
    .then((message) => console.log(message))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
