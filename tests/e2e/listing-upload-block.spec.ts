import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { type Browser, type Page } from '@playwright/test';
import {
  createClient,
  type Session as SupabaseSession,
  type SupabaseClient,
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

async function screenshot(page: Page, name: string) {
  if (!SCREENSHOT_DIR) return;
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, `${name}.png`),
    animations: 'disabled',
  });
}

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

interface TestUser {
  id: string;
  session: SupabaseSession;
}

async function createUser(
  admin: SupabaseClient,
  label: string,
): Promise<TestUser> {
  const token = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const email = `e2e-upload-${label}-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `Upload ${label}` },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  await admin
    .from('profiles')
    .update({
      display_name: `Upload ${label}`,
      onboarding_completed: true,
      contact_phone_or_line: '081-234-5678',
    })
    .eq('id', data.user.id);
  const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
  const { data: signedIn, error: signInError } =
    await anon.auth.signInWithPassword({ email, password });
  if (signInError || !signedIn.session) {
    throw new Error(`signIn: ${signInError?.message}`);
  }
  return { id: data.user.id, session: signedIn.session };
}

async function signedInPage(browser: Browser, user: TestUser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await context.addInitScript(
    ({ key, serialized }) => window.localStorage.setItem(key, serialized),
    { key: STORAGE_KEY, serialized: JSON.stringify(user.session) },
  );
  return { context, page: await context.newPage() };
}

test.describe('Saving a Listing while a new PromptPay QR uploads', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `upload-block-${run}`;
  let host: TestUser;
  let studioId = '';
  let listingId = '';
  let sessionId = '';
  let oldQrUrl = '';

  test.beforeAll(async () => {
    host = await createUser(admin, 'host');

    const objectPath = `${host.id}/e2e-${run}.png`;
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
        owner_id: host.id,
        name: `Upload Block Studio ${run}`,
        bio: 'E2E studio for the upload block',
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
        title: `Upload Block Class ${run}`,
        tagline: 'Pay by PromptPay',
        category: 'Craft',
        categories: ['Craft'],
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        google_maps_url: 'https://maps.app.goo.gl/e2e-upload-block',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'non_refundable',
        images: [
          { url: oldQrUrl, alt: 'Cover' },
          { url: '/images/preview-default.png', alt: 'Studio 2' },
          { url: '/images/preview-default.png', alt: 'Studio 3' },
        ],
        about: {
          intro: 'A class.',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptpay_qr_url: oldQrUrl,
        promptpay_account_name: 'Upload Block Studio',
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

    const start = new Date(Date.now() + 5 * 86_400_000);
    start.setUTCHours(4, 0, 0, 0);
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
        capacity: 4,
        status: 'open',
      })
      .select('id')
      .single();
    if (sessionError || !session)
      throw new Error(`session: ${sessionError?.message}`);
    sessionId = session.id;
  });

  test.afterAll(async () => {
    if (sessionId) await admin.from('sessions').delete().eq('id', sessionId);
    if (listingId) await admin.from('listings').delete().eq('id', listingId);
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    if (host) await admin.auth.admin.deleteUser(host.id);
  });

  test('the Host cannot save until the upload ends', async ({ browser }) => {
    const { context, page } = await signedInPage(browser, host);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      /storage\/v1\/object\/promptpay-qrs-private\//,
      async (route) => {
        await held;
        await route.continue();
      },
    );

    await page.goto(`/host/${slug}/edit?step=payment`);
    const preview = page.getByAltText('Uploaded PromptPay QR preview');
    await expect(preview).toHaveAttribute('src', signedLinkTo(oldQrUrl));
    await page
      .locator('input[aria-label="Upload PromptPay QR image"]')
      .setInputFiles(NEW_QR);

    const previewBtn = page.getByRole('button', {
      name: 'Preview',
      exact: true,
    });
    const wait = page.getByText('Wait for the upload to finish');
    await expect(previewBtn).toBeDisabled();
    await expect(wait).toBeVisible();
    await screenshot(page, 'uploading-step-3');
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    const continueBtn = page.getByRole('button', {
      name: 'Continue',
      exact: true,
    });
    await expect(continueBtn).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Save & exit', exact: true }),
    ).toBeDisabled();
    await expect(wait).toBeInViewport();
    await screenshot(page, 'uploading-step-1');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);

    release();
    await expect(wait).toBeHidden();
    await expect(continueBtn).toBeEnabled();
    await continueBtn.click();
    await expect(previewBtn).toBeEnabled();
    await expect(preview).not.toHaveAttribute('src', signedLinkTo(oldQrUrl));
    const newQrUrl = referenceOf((await preview.getAttribute('src'))!);
    await previewBtn.click();
    const save = page.getByRole('button', {
      name: 'Save changes',
      exact: true,
    });
    await expect(save).toBeEnabled();

    // A fast double tap: two real taps at the same point
    const box = (await save.boundingBox())!;
    const tap = () =>
      page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await tap();
    await page.waitForTimeout(100);
    await tap();
    const dialog = page.getByRole('dialog', {
      name: 'Change your PromptPay QR?',
    });
    await expect(page.getByTestId('tap-shield')).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await screenshot(page, 'dialog');

    await dialog.getByRole('button', { name: 'CANCEL' }).click();
    await expect(save).toBeFocused();
    await save.click();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(save).toBeFocused();

    let finishSave = () => {};
    const saveHeld = new Promise<void>((resolve) => (finishSave = resolve));
    await page.route(/\/rest\/v1\//, async (route) => {
      if (route.request().method() !== 'GET') await saveHeld;
      await route.continue();
    });
    await save.click();
    await dialog.getByRole('button', { name: 'CONFIRM AND SAVE' }).click();
    // No file can change while the save runs (payment step stays mounted while hidden on preview)
    await expect(
      page.locator('[data-wizard-step="payment"] button', {
        hasText: 'Replace QR',
      }),
    ).toBeDisabled();
    await expect(
      page.locator('[data-wizard-step="payment"] button', {
        hasText: 'Remove',
      }),
    ).toBeDisabled();
    await screenshot(page, 'saving-step-3');
    finishSave();
    await expect(page).toHaveURL(/\/host$/);
    const { data } = await admin
      .from('listings')
      .select('promptpay_qr_url')
      .eq('id', listingId)
      .single();
    expect(data?.promptpay_qr_url).toBe(newQrUrl);
    expect(errors).toEqual([]);
    await context.close();
  });
});
