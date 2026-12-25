import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var ${name} for the E2E suite.`);
  }
  return value;
}

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

const SUPABASE_URL = requireEnv('VITE_SUPABASE_URL');
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
// The mail server of the local Supabase (`[local_smtp]` in config.toml)
const MAIL_URL = process.env.SUPABASE_MAIL_URL ?? 'http://127.0.0.1:54324';

// The admin API cannot remove an email, so SQL does it
function removeAuthEmail(userId: string) {
  const projectId =
    process.env.SUPABASE_PROJECT_ID ??
    /^project_id\s*=\s*"([^"]+)"/m.exec(
      readFileSync('supabase/config.toml', 'utf8'),
    )?.[1];
  const output = execFileSync('docker', [
    'exec',
    `supabase_db_${projectId}`,
    'psql',
    '-U',
    'postgres',
    '-d',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
    '-c',
    `update auth.users set email = null where id = '${userId}';
     delete from auth.identities where user_id = '${userId}' and provider = 'email';`,
  ]).toString();
  if (!/^UPDATE 1$/m.test(output)) {
    throw new Error(
      `The User is not in supabase_db_${projectId}: set SUPABASE_PROJECT_ID to the stack that VITE_SUPABASE_URL points to.`,
    );
  }
}

interface Mail {
  Subject: string;
  HTML: string;
}

async function readMails(to: string): Promise<Mail[]> {
  const list = (await (
    await fetch(
      `${MAIL_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
    )
  ).json()) as { messages: { ID: string }[] };
  return Promise.all(
    list.messages.map(
      async ({ ID }) =>
        (await (
          await fetch(`${MAIL_URL}/api/v1/message/${ID}`)
        ).json()) as Mail,
    ),
  );
}

// Newest first
async function waitForMails(to: string, count: number): Promise<Mail[]> {
  await expect.poll(async () => (await readMails(to)).length).toBe(count);
  return readMails(to);
}

const codeIn = (mail: Mail) => /\b\d{6}\b/.exec(mail.HTML)?.[0] ?? '';

test.describe('Add an email in My Profile (#769)', () => {
  const suffix = crypto.randomBytes(4).toString('hex');
  const takenEmail = `e2e-taken-${suffix}@goooodstuff.test`;
  const newEmail = `e2e-added-${suffix}@goooodstuff.test`;
  const userIds: string[] = [];
  let admin: SupabaseClient;
  let userId = '';
  let storedSession = '';

  test.beforeAll(async () => {
    admin = createClient(
      SUPABASE_URL,
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      CLIENT_OPTIONS,
    );
    const taken = await admin.auth.admin.createUser({
      email: takenEmail,
      email_confirm: true,
    });
    if (taken.error) throw new Error(taken.error.message);
    userIds.push(taken.data.user.id);

    const password = `Test!${crypto.randomBytes(12).toString('hex')}`;
    const created = await admin.auth.admin.createUser({
      phone: `+668${crypto.randomInt(10_000_000, 100_000_000)}`,
      password,
      phone_confirm: true,
    });
    if (created.error) throw new Error(created.error.message);
    userId = created.data.user.id;
    userIds.push(userId);

    // Phone sign-in is off in config.toml, so borrow an email to sign in, then remove it
    const borrowed = `e2e-borrowed-${suffix}@goooodstuff.test`;
    const added = await admin.auth.admin.updateUserById(userId, {
      email: borrowed,
      email_confirm: true,
    });
    if (added.error) throw new Error(added.error.message);
    let saved = '';
    const client = createClient(
      SUPABASE_URL,
      requireEnv('VITE_SUPABASE_ANON_KEY'),
      {
        auth: {
          autoRefreshToken: false,
          detectSessionInUrl: false,
          storageKey: STORAGE_KEY,
          storage: {
            getItem: () => saved || null,
            setItem: (_key, value) => {
              saved = value;
            },
            removeItem: () => {
              saved = '';
            },
          },
        },
      },
    );
    const signedIn = await client.auth.signInWithPassword({
      email: borrowed,
      password,
    });
    if (signedIn.error) throw new Error(signedIn.error.message);
    removeAuthEmail(userId);
    const refreshed = await client.auth.refreshSession();
    if (refreshed.error) throw new Error(refreshed.error.message);
    expect(refreshed.data.user?.email).toBeFalsy();
    storedSession = saved;

    const profile = await admin
      .from('profiles')
      .update({
        display_name: 'Line Guest',
        contact_phone_or_line: '@lineguest',
        onboarding_completed: true,
        email: null,
      })
      .eq('id', userId);
    if (profile.error) throw new Error(profile.error.message);
  });

  test.afterAll(async () => {
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  test('a User with no email adds one with a code', async ({ page }) => {
    await page.addInitScript(
      ([key, value]) => {
        // Once: a later load must keep the session that the app saved
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      },
      [STORAGE_KEY, storedSession] as const,
    );
    await page.goto('/profile');

    const card = page.getByRole('region', { name: 'Add your email' });
    await card.getByLabel('Email').fill(takenEmail);
    await card.getByRole('button', { name: 'Send code' }).click();
    await expect(card.getByRole('alert')).toHaveText(
      'This email is already used by another account. Sign in to that account, or use another email.',
    );

    await card.getByLabel('Email').fill(newEmail);
    await card.getByRole('button', { name: 'Send code' }).click();
    const [first] = await waitForMails(newEmail, 1);
    expect(first.Subject).toBe('Your Goooodstuff email confirmation code');
    expect(first.HTML).not.toMatch(/<a\b|https?:/);
    const firstCode = codeIn(first);

    await card
      .getByLabel('Digit 1 of 6')
      .fill(firstCode === '000000' ? '111111' : '000000');
    await card.getByRole('button', { name: 'Verify' }).click();
    await expect(card.getByRole('alert')).toHaveText(
      'Token has expired or is invalid',
    );

    // Auth allows one email a second (`max_frequency`)
    await page.waitForTimeout(1100);
    await card.getByRole('button', { name: 'Resend' }).click();
    await expect(card.getByRole('status')).toContainText(newEmail);
    const [latest] = await waitForMails(newEmail, 2);
    await card.getByLabel('Digit 1 of 6').fill(codeIn(latest));
    await card.getByRole('button', { name: 'Verify' }).click();

    await expect(page.getByText('Email added')).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByText(newEmail)).toBeVisible();

    const { data, error } = await admin
      .from('profiles')
      .select('email')
      .eq('id', userId)
      .single();
    expect(error).toBeNull();
    expect(data?.email).toBe(newEmail);

    await page.reload();
    await expect(page.getByText(newEmail)).toBeVisible();
    await expect(card).toHaveCount(0);
  });
});
