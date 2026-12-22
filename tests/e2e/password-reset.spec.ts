import crypto from 'node:crypto';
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

test.describe('Password reset with a code (#449)', () => {
  const email = `e2e-reset-${crypto.randomBytes(4).toString('hex')}@goooodstuff.test`;
  const oldPassword = `Old1${crypto.randomBytes(8).toString('hex')}`;
  const newPassword = `New1${crypto.randomBytes(8).toString('hex')}`;
  let admin: SupabaseClient;
  let userId = '';

  test.beforeAll(async () => {
    admin = createClient(
      requireEnv('VITE_SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      CLIENT_OPTIONS,
    );
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: oldPassword,
      email_confirm: true,
      user_metadata: { display_name: 'Reset Guest' },
    });
    if (error || !data.user) throw new Error(error?.message ?? 'No user');
    userId = data.user.id;
    const { error: profileError } = await admin
      .from('profiles')
      .update({ display_name: 'Reset Guest', onboarding_completed: true })
      .eq('id', userId);
    if (profileError) throw new Error(profileError.message);
  });

  test.afterAll(async () => {
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  test('the code signs the User in only after a new password is chosen', async ({
    page,
  }) => {
    // CI runs Supabase without a mail server, so only the send is faked; the code and the password change are real
    let sends = 0;
    await page.route('**/auth/v1/recover**', (route) => {
      sends += 1;
      return route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        json: {},
      });
    });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await expect(
      page.getByRole('heading', { name: 'Check your email' }),
    ).toBeVisible();

    expect(sends).toBe(1);

    // The admin API gives the code that the email would hold
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
    });
    if (error) throw new Error(error.message);
    await page.getByLabel('Digit 1 of 6').fill(data.properties.email_otp);
    await page.getByRole('button', { name: 'Verify' }).click();

    await page.getByLabel('New password').fill(newPassword);
    await page
      .getByLabel('Confirm password', { exact: true })
      .fill(newPassword);
    expect(new URL(page.url()).pathname).toBe('/login');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForURL('**/discover');

    const client = createClient(
      requireEnv('VITE_SUPABASE_URL'),
      requireEnv('VITE_SUPABASE_ANON_KEY'),
      CLIENT_OPTIONS,
    );
    const oldTry = await client.auth.signInWithPassword({
      email,
      password: oldPassword,
    });
    expect(oldTry.error).not.toBeNull();
    const newTry = await client.auth.signInWithPassword({
      email,
      password: newPassword,
    });
    expect(newTry.error).toBeNull();
  });
});
