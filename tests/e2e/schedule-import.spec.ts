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

// Needs the Worker with FLAG_OVERRIDES=ai-schedule-import=true and SCHEDULE_READER=stub in .dev.vars.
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
          images: [
            {
              url: '/icons/icon-192.png',
              alt: 'Cover 1',
            },
            {
              url: '/icons/icon-192.png',
              alt: 'Cover 2',
            },
            {
              url: '/icons/icon-192.png',
              alt: 'Cover 3',
            },
          ],
          about: {
            intro: 'Wheel throwing for beginners.',
            steps: [],
            included: [],
            goodToKnow: [],
          },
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
    // Also the Listings that the New Workshop test made
    const { data: made } = await admin
      .from('listings')
      .select('id')
      .eq('studio_id', studioId);
    for (const id of new Set([
      ...listingIds,
      ...(made ?? []).map((row) => row.id as string),
    ])) {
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
    const scheduledChips = page.locator(
      '[data-wizard-step="dates"] [class*="bg-secondary/50"] button',
    );
    const goToDates = async () => {
      for (let i = 0; i < 7; i++) {
        await page
          .getByRole('button', { name: 'Continue', exact: true })
          .click();
      }
    };

    await page.goto(`/host/${slugs[0]}/edit`);
    // By id: the field is on Step 04 (about), hidden while Import is used on Step 10 (dates)
    const title = page.locator('#wizard-workshop-title');
    await title.fill(`Typed ${token}`);
    await goToDates();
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
    await expect(scheduledChips).toHaveCount(2);
    await page.getByRole('button', { name: 'Save & exit' }).click();
    await expect(page).toHaveURL(/\/host$/);

    // Without a reload: the last result lives in memory
    await page.locator(`a[href="/host/${slugs[1]}/edit"]`).click();
    await goToDates();
    await open();
    await expect(sheet.getByText('9 AI Credits left')).toBeVisible();
    await sheet.getByRole('button', { name: /Use your last import/ }).click();
    await add();
    await expect(scheduledChips).toHaveCount(2);
    await open();
    await expect(sheet.getByText('9 AI Credits left')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Save & exit' }).click();
    await expect(page).toHaveURL(/\/host$/);

    for (const slug of slugs) {
      await page.goto(`/host/${slug}/edit?step=dates`);
      await expect(scheduledChips).toHaveCount(2);
    }
    await page.goto(`/host/${slugs[0]}/edit`);
    await expect(title).toHaveValue(`Typed ${token}`);
  });

  test('starts new Listings from one import, one workshop after another', async ({
    page,
  }) => {
    let imports = 0;
    page.on('request', (request) => {
      if (request.url().includes('/api/schedule-import')) imports += 1;
    });
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);

    const sheet = page.getByRole('dialog');
    const row = page.getByRole('button', { name: /^Import your workshops/ });
    const title = page.locator('#wizard-workshop-title');
    const workshop = sheet.getByLabel('Title', { exact: true });
    const use = (count: string) =>
      sheet.getByRole('button', { name: `Use title and ${count}` }).click();
    const rounds = page.getByRole('button', { name: /^Remove \d\d:\d\d on / });
    const scheduledChip = page
      .locator('[data-wizard-step="dates"] [class*="bg-secondary/50"] button')
      .first();
    const save = () =>
      page.getByRole('button', { name: 'Save & exit' }).click();
    const heading = (name: string) =>
      page.getByRole('heading', { name, exact: true });

    await page.goto('/host');
    await page.locator('a[href="/host/new"]').first().click();
    await row.click();
    await sheet.getByRole('button', { name: 'Text', exact: true }).click();
    await sheet.getByRole('textbox').fill('stub:classes');
    await sheet.getByRole('button', { name: 'Read schedule' }).click();
    await expect(heading('Which workshop is this?')).toBeFocused();
    await sheet.getByRole('checkbox', { name: /Stub Candle Making/ }).check();
    await sheet.getByRole('button', { name: 'Next: check the dates' }).click();
    await expect(workshop).toHaveValue('Stub Candle Making');
    await use('2 dates');
    await expect(
      page.getByRole('group', { name: 'Title and 2 dates filled in' }),
    ).toBeFocused();
    await expect(title).toHaveValue('Stub Candle Making');
    await expect(row).toHaveCount(0);

    // Swaps to another workshop of the same result, and back
    const swap = async (name: RegExp, count: string) => {
      await page
        .getByRole('button', { name: 'Choose another workshop' })
        .click();
      await sheet.getByRole('checkbox', { name }).check();
      await sheet
        .getByRole('button', { name: 'Next: check the dates' })
        .click();
      await use(count);
      await expect(
        page.getByRole('group', { name: `Title and ${count} filled in` }),
      ).toBeFocused();
    };
    await swap(/Stub Clay Night/, '1 date');
    await expect(title).toHaveValue('Stub Clay Night');
    await page.getByRole('button', { name: /1 date/ }).click();
    await scheduledChip.click();
    await expect(rounds).toHaveCount(1);
    for (let i = 0; i < 7; i++) {
      await page.getByRole('button', { name: 'Back', exact: true }).click();
    }
    await swap(/Stub Candle Making/, '2 dates');
    await expect(title).toHaveValue('Stub Candle Making');

    // A failed save keeps the form
    await page.route('**/rest/v1/listings*', (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({ status: 500, json: { message: 'e2e failure' } })
        : route.fallback(),
    );
    await save();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/host\/new$/);
    await expect(title).toHaveValue('Stub Candle Making');
    await page.unroute('**/rest/v1/listings*');

    await save();
    await expect(
      heading('Stub Candle Making is saved as a draft'),
    ).toBeFocused();
    await expect(page.getByRole('button', { name: /^Create / })).toHaveCount(2);
    await page.getByRole('button', { name: 'Create Stub Clay Night' }).click();

    await expect(page).toHaveURL(/\/host\/new$/);
    await expect(workshop).toHaveValue('Stub Clay Night');
    // Before the sheet fills it in, the next form is empty
    await expect(title).toHaveValue('');
    await use('1 date');
    await expect(title).toHaveValue('Stub Clay Night');
    await page.getByRole('button', { name: /1 date/ }).click();
    await scheduledChip.click();
    await expect(rounds).toHaveCount(1);
    // Only the row in step 1 offers Import on a new Listing
    await expect(
      page.getByRole('button', { name: 'Import', exact: true }),
    ).toHaveCount(0);
    await save();

    await expect(heading('Stub Clay Night is saved as a draft')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Create / })).toHaveCount(1);
    expect(imports).toBe(1);
    const stored = await page.evaluate(() =>
      JSON.stringify([
        { ...localStorage },
        { ...sessionStorage },
        history.state,
        location.href,
      ]),
    );
    expect(stored).not.toContain('Stub Tufting');

    // Back leaves for Host Studio: the saved form is not in history
    await page.goBack();
    await expect(page).toHaveURL(/\/host$/);
    await page.goto('/host/import-next');
    await expect(page).toHaveURL(/\/host$/);
  });

  test('survives Back while Host Studio still loads after a save', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
    // Both the dev server's module and the built chunk carry this name
    await page.route(/HostDashboardPage[^/]*$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 6_000));
      await route.continue();
    });
    const save = page.getByRole('button', { name: 'Save & exit' });

    await page.goto(`/host/${slugs[1]}/edit`);
    await expect(page.locator('#wizard-workshop-title')).toHaveValue(/.+/);
    await save.click();
    await expect(page).toHaveURL(/\/host$/);
    await page.goBack();
    await expect(save).toBeEnabled({ timeout: 2_000 });

    const name = `Back ${token}`;
    await page.goto('/host/new');
    await page.locator('#wizard-workshop-title').fill(name);
    await save.click();
    await expect(page).toHaveURL(/\/host$/);
    await page.goBack();
    // The saved form moves on again, and never offers a second save
    await expect(page).toHaveURL(/\/host$/);
    await expect(save).toBeDisabled();
    await expect(
      page.getByRole('heading', { name: 'Tell us about your workshop' }),
    ).toHaveCount(0);
    const { count } = await admin
      .from('listings')
      .select('id', { count: 'exact', head: true })
      .eq('title', name);
    expect(count).toBe(1);
  });

  test('leaves the Listing form as before while the flag is off', async ({
    page,
  }) => {
    await page.route('**/api/flags', async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), 'ai-schedule-import': false },
      });
    });
    await page.goto('/login');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);

    const flags = page.waitForResponse('**/api/flags');
    await page.goto(`/host/${slugs[0]}/edit?step=dates`);
    await flags;
    await expect(
      page.getByRole('button', { name: 'Save & exit' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Import', exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});
