import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  createClient,
  type Session as SupabaseSession,
} from '@supabase/supabase-js';
import { test, expect } from './fixtures';
import { referenceOf, signedLinkTo } from './qrLinks';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';

// Static PromptPay QRs of made-up phone numbers
const asset = (name: string) =>
  path.resolve(process.cwd(), 'tests/e2e/assets', name);
const OLD_QR = asset('promptpay-0812345678.png');
const NEW_QR = asset('promptpay-0898765432.png');

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

test.describe('A Published Listing with only past Sessions', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `past-listing-${run}`;
  let hostId = '';
  let session: SupabaseSession;
  let studioId = '';
  let listingId = '';
  let oldQrUrl = '';

  test.beforeAll(async () => {
    const email = `e2e-past-${run}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: 'Past Host' },
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    hostId = data.user.id;
    await admin
      .from('profiles')
      .update({
        display_name: 'Past Host',
        onboarding_completed: true,
        contact_phone_or_line: '081-234-5678',
      })
      .eq('id', hostId);
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const signedIn = await anon.auth.signInWithPassword({ email, password });
    if (!signedIn.data.session) {
      throw new Error(`signIn: ${signedIn.error?.message}`);
    }
    session = signedIn.data.session;

    const objectPath = `${hostId}/e2e-${run}.png`;
    const { error: uploadError } = await admin.storage
      .from('promptpay-qrs-private')
      .upload(objectPath, fs.readFileSync(OLD_QR), {
        contentType: 'image/png',
      });
    if (uploadError) throw new Error(`upload: ${uploadError.message}`);
    oldQrUrl = admin.storage
      .from('promptpay-qrs-private')
      .getPublicUrl(objectPath).data.publicUrl;

    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Past Studio ${run}`,
        bio: 'E2E studio with a past Listing',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio)
      throw new Error(`studio: ${studioError?.message}`);
    studioId = studio.id;

    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Past Class ${run}`,
        tagline: 'Pay by PromptPay',
        category: 'Craft',
        categories: ['Craft'],
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        google_maps_url: 'https://maps.app.goo.gl/e2e-past',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'non_refundable',
        images: [
          { url: '/icons/icon-192.png', alt: 'Cover' },
          { url: '/icons/icon-192.png', alt: 'Photo 2' },
          { url: '/icons/icon-192.png', alt: 'Photo 3' },
        ],
        about: {
          intro: 'A class.',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptpay_qr_url: oldQrUrl,
        promptpay_account_name: 'Past Studio',
        promptpay_id: '0812345678',
        promptpay_target_type: 'phone',
        promptpay_target: '0812345678',
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id;

    const start = new Date(Date.now() - 5 * 86_400_000);
    start.setUTCHours(4, 0, 0, 0);
    const { error: sessionError } = await admin.from('sessions').insert({
      listing_id: listingId,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
      capacity: 4,
      status: 'open',
    });
    if (sessionError) throw new Error(`session: ${sessionError.message}`);
  });

  test.afterAll(async () => {
    if (listingId) {
      await admin.from('sessions').delete().eq('listing_id', listingId);
      await admin.from('listings').delete().eq('id', listingId);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    if (hostId) await admin.auth.admin.deleteUser(hostId);
  });

  test('the Host changes the QR, confirms, and it is saved', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const shot = async (name: string) => {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);
      if (SCREENSHOT_DIR) {
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
      }
    };
    const sessions = async () =>
      (await admin.from('sessions').select('*').eq('listing_id', listingId))
        .data;
    const sessionsBefore = await sessions();

    await page.goto(`/host/${slug}/edit?step=dates`);
    const heading = page.getByText('Scheduled sessions');
    await expect(heading).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Dates & times' }),
    ).toBeVisible();
    // The other steps stay mounted and hidden, with their own "Required to publish"
    await expect(
      page.getByText('Required to publish').filter({ visible: true }),
    ).toHaveCount(0);
    await shot('past-listing-schedule.png');

    await page.goto(`/host/${slug}/edit?step=preview`);
    const preview = page.getByAltText('Uploaded PromptPay QR preview');
    await expect(preview).toHaveAttribute('src', signedLinkTo(oldQrUrl));
    await page
      .locator('input[aria-label="Upload PromptPay QR image"]')
      .setInputFiles(NEW_QR);
    await expect(preview).not.toHaveAttribute('src', signedLinkTo(oldQrUrl));
    const newQrUrl = referenceOf((await preview.getAttribute('src'))!);

    await page
      .getByRole('button', { name: 'Save changes', exact: true })
      .click();
    const dialog = page.getByRole('dialog', {
      name: 'Change your PromptPay QR?',
    });
    await expect(dialog).toContainText('This QR pays phone 089…432');
    await shot('past-listing-qr-dialog.png');
    await dialog.getByRole('button', { name: 'CONFIRM AND SAVE' }).click();
    await expect(page).toHaveURL(/\/host$/);
    await expect(page.getByText('Workshop changes published')).toBeVisible();
    await expect(page.getByText(`Past Class ${run}`)).toBeVisible();
    await shot('past-listing-saved.png');

    await page.goto(`/host/${slug}/edit?step=preview`);
    await page.reload();
    await expect(preview).toHaveAttribute('src', signedLinkTo(newQrUrl));
    await page
      .getByRole('button', { name: 'Save & exit', exact: true })
      .click();
    await expect(page).toHaveURL(/\/host$/);

    const { data: saved } = await admin
      .from('listings')
      .select('status, promptpay_qr_url, promptpay_target')
      .eq('id', listingId)
      .single();
    expect(saved).toEqual({
      status: 'published',
      promptpay_qr_url: newQrUrl,
      promptpay_target: '0898765432',
    });
    expect(await sessions()).toEqual(sessionsBefore);
    expect(errors).toEqual([]);
    await context.close();
  });

  test('a past date is locked and stays as it was after a save', async ({
    browser,
  }) => {
    // A past Session with more booked Seats than the new Capacity
    await admin
      .from('sessions')
      .update({ booked_seats: 4, status: 'full' })
      .eq('listing_id', listingId);
    const sessions = async () =>
      (
        await admin
          .from('sessions')
          .select('*')
          .eq('listing_id', listingId)
          .order('starts_at')
      ).data!;
    const [past] = await sessions();

    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const shot = async (name: string) => {
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(390);
      if (SCREENSHOT_DIR) {
        await page
          .getByText('Scheduled sessions')
          .evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
      }
    };
    const locked = page.locator('[title="Past session, locked"]');
    const datePills = page
      .locator('[data-wizard-step="dates"] button')
      .filter({ hasText: /\(\d+\)/ });

    await page.goto(`/host/${slug}/edit?step=dates`);
    await expect(datePills).toHaveCount(1);
    await datePills.first().click();
    await expect(locked).toHaveCount(1);
    await expect(
      page.getByRole('button', { name: /^Remove 11:00/ }),
    ).toHaveCount(0);
    await shot('past-date-locked.png');

    await page.getByRole('button', { name: 'Next month' }).click();
    await page.getByLabel('Month calendar').getByRole('button').nth(14).click();
    await page
      .getByRole('button', { name: 'Add start time', exact: true })
      .click();
    await page.getByRole('button', { name: '10:00 AM', exact: true }).click();
    await page
      .getByRole('button', { name: 'Apply times', exact: true })
      .click();
    await expect(datePills).toHaveCount(2);
    await shot('past-date-with-upcoming.png');

    // Step 11: Pricing -> lower capacity from 4 to 3
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Decrease capacity' }).click();
    // Step 12: Discounts -> Step 13: Payment -> Step 14: Preview -> Save changes
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page
      .getByRole('button', { name: 'Save changes', exact: true })
      .click();
    await expect(page).toHaveURL(/\/host$/);

    await page.goto(`/host/${slug}/edit?step=dates`);
    await expect(datePills).toHaveCount(2);
    await datePills.first().click();
    await expect(locked).toHaveCount(1);
    await datePills.nth(1).click();
    await expect(
      page.getByRole('button', { name: /^Remove 10:00/ }),
    ).toHaveCount(1);
    const after = await sessions();
    expect(after).toHaveLength(2);
    expect(after[0]).toEqual(past);
    expect(after[1].capacity).toBe(3);
    expect(errors).toEqual([]);
    await context.close();
  });
});
