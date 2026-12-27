import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { test, expect } from './fixtures';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var ${name} for the E2E suite.`);
  }
  return value;
}

const SUPABASE_URL = requireEnv('VITE_SUPABASE_URL');
const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

// Needs the Worker with FLAG_OVERRIDES=schedule-import=true and SCHEDULE_READER=stub in .dev.vars.
test.describe('Schedule Import (#590)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  const email = `e2e-import-host-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const slugs = [`import-first-${token}`, `import-second-${token}`];
  const listingIds: string[] = [];
  let admin: SupabaseClient;
  let userId = '';
  let studioId = '';

  test.beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(error?.message);
    userId = data.user.id;
    const { error: profileError } = await admin
      .from('profiles')
      .update({ display_name: 'Import', onboarding_completed: true })
      .eq('id', userId);
    if (profileError) throw new Error(profileError.message);
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: userId,
        name: `Import Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio) throw new Error(studioError?.message);
    studioId = studio.id as string;
    for (const slug of slugs) {
      const { data: listing, error: listingError } = await admin
        .from('listings')
        .insert({
          studio_id: studioId,
          slug,
          title: slug,
          tagline: 'Wheel throwing for beginners.',
          category: 'Craft',
          neighborhood: 'Ari',
          meeting_point: 'Soi Ari 4',
          price: 0,
          status: 'paused',
        })
        .select('id')
        .single();
      if (listingError || !listing) throw new Error(listingError?.message);
      listingIds.push(listing.id as string);
    }
  });

  test.afterAll(async () => {
    for (const id of listingIds) {
      await admin.from('sessions').delete().eq('listing_id', id);
      await admin.from('listings').delete().eq('id', id);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  test('imports dates, saves them, and reuses the result for free', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);

    const sheet = page.getByRole('dialog');
    const open = () =>
      page.getByRole('button', { name: 'Import', exact: true }).click();
    const add = () =>
      sheet.getByRole('button', { name: 'Add 2 dates' }).click();
    const rounds = page.getByRole('button', { name: /^Remove \d\d:\d\d on / });

    await page.goto(`/host/${slugs[0]}/edit`);
    // By id: the field is on step 1, hidden while Import is used on step 2
    const title = page.locator('#host-workshop-title');
    await title.fill(`Typed ${token}`);
    await page.getByRole('button', { name: 'NEXT' }).click();
    await open();
    await expect(sheet.getByText('10 AI Credits left')).toBeVisible();
    await sheet.getByRole('button', { name: 'Text', exact: true }).click();
    await sheet.getByRole('textbox').fill('stub:fail');
    await sheet.getByRole('button', { name: 'Read schedule' }).click();
    await expect(sheet.getByRole('alert')).toContainText('No AI Credit');
    await sheet.getByRole('button', { name: 'Close Import' }).click();
    await expect(title).toHaveValue(`Typed ${token}`);
    await open();
    await sheet.getByRole('button', { name: 'Text', exact: true }).click();
    await sheet.getByRole('textbox').fill('stub:drafts');
    await sheet.getByRole('button', { name: 'Read schedule' }).click();
    await expect(sheet.getByRole('checkbox')).toHaveCount(3);
    await add();
    await expect(page.getByText('2 added, 0 skipped')).toBeVisible();
    await expect(rounds).toHaveCount(2);
    await page.getByRole('button', { name: 'SAVE DRAFT' }).click();
    await expect(page).toHaveURL(/\/host$/);

    // Without a reload: the last result lives in memory
    await page.locator(`a[href="/host/${slugs[1]}/edit"]`).click();
    await page.getByRole('button', { name: 'NEXT' }).click();
    await open();
    await expect(sheet.getByText('9 AI Credits left')).toBeVisible();
    await sheet.getByRole('button', { name: /Use your last import/ }).click();
    await add();
    await expect(rounds).toHaveCount(2);
    await open();
    await expect(sheet.getByText('9 AI Credits left')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'SAVE DRAFT' }).click();
    await expect(page).toHaveURL(/\/host$/);

    for (const slug of slugs) {
      await page.goto(`/host/${slug}/edit?step=2`);
      await expect(rounds).toHaveCount(2);
    }
    await page.goto(`/host/${slugs[0]}/edit`);
    await expect(title).toHaveValue(`Typed ${token}`);
  });

  test('leaves the Listing form as before while the flag is off', async ({
    page,
  }) => {
    await page.route('**/api/flags', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), 'schedule-import': false },
      });
    });
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);

    const flags = page.waitForResponse('**/api/flags');
    await page.goto(`/host/${slugs[0]}/edit?step=2`);
    await flags;
    await expect(
      page.getByRole('button', { name: 'SAVE DRAFT' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Import', exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
