import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PNG } from 'pngjs';
import type { Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';
const NATIONAL_ID = '1234567890123';
const BUCKET = 'promptpay-qrs-private';

// A picture that looks like a QR; it does not need to be readable
function picture(): Buffer {
  const cells = 21;
  const cell = 10;
  const png = new PNG({ width: cells * cell, height: cells * cell });
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const col = Math.floor(x / cell);
      const row = Math.floor(y / cell);
      const dark = (row * 7 + col * 13 + row * col) % 2 === 0;
      const at = (y * png.width + x) * 4;
      png.data.fill(dark ? 20 : 255, at, at + 3);
      png.data[at + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

async function screenshot(page: Page, name: string) {
  if (!SCREENSHOT_DIR) return;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOT_DIR, name) });
}

test.describe('The Static PromptPay QR is private (#512)', () => {
  let admin: SupabaseClient;
  const token = crypto.randomBytes(3).toString('hex');
  const slug = `private-qr-${token}`;
  const email = (role: string) =>
    `e2e-private-${role}-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const userIds: string[] = [];
  let listingId = '';
  let studioId = '';
  let sessionId = '';
  let objectPath = '';

  async function createUser(role: string) {
    const { data, error } = await admin.auth.admin.createUser({
      email: email(role),
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    userIds.push(data.user.id);
    await admin
      .from('profiles')
      .update({ display_name: 'Nok Guest', onboarding_completed: true })
      .eq('id', data.user.id);
    return data.user.id;
  }

  test.beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false },
    });
    const hostId = await createUser('host');
    await createUser('guest');
    objectPath = `${hostId}/qr-${token}.png`;
    const upload = await admin.storage
      .from(BUCKET)
      .upload(objectPath, picture(), { contentType: 'image/png' });
    if (upload.error) throw new Error(upload.error.message);
    const studio = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Private QR Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studio.error) throw new Error(studio.error.message);
    studioId = studio.data.id;
    const listing = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Private QR Pottery ${token}`,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 950,
        status: 'published',
        promptpay_qr_url: `${SUPABASE_URL}/storage/v1/object/authenticated/${BUCKET}/${objectPath}`,
        promptpay_account_name: 'Somsri J.',
        promptpay_id: NATIONAL_ID,
        promptpay_target_type: 'national_id',
        promptpay_target: NATIONAL_ID,
      })
      .select('id')
      .single();
    if (listing.error) throw new Error(listing.error.message);
    listingId = listing.data.id;
    const start = Date.now() + 3 * 86_400_000;
    const session = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: new Date(start).toISOString(),
        ends_at: new Date(start + 7_200_000).toISOString(),
        capacity: 8,
      })
      .select('id')
      .single();
    if (session.error) throw new Error(session.error.message);
    sessionId = session.data.id;
  });

  test.afterAll(async () => {
    await admin.from('sessions').delete().eq('listing_id', listingId);
    await admin.from('listings').delete().eq('id', listingId);
    await admin.from('studios').delete().eq('id', studioId);
    await admin.storage.from(BUCKET).remove([objectPath]);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  test('a Guest signs in from Pay, then sees the QR and a masked national ID', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      // The local PostgREST rejects the apikey query parameter of the preload fetch with a 400
      const local = message.location().url.includes('apikey=');
      if (message.type() === 'error' && !local) errors.push(message.text());
    });

    await page.goto(`/listings/${slug}/pay?sessionId=${sessionId}&adults=2`);
    const signIn = page.getByRole('button', {
      name: 'Sign in to see the PromptPay QR',
    });
    await expect(signIn).toBeVisible();
    await expect(page.locator('img[alt^="Static PromptPay QR"]')).toHaveCount(
      0,
    );
    await expect(page.getByText('Somsri J.')).toHaveCount(0);
    await page.locator('#pay-guest-contact').fill('089-555-0142');
    await screenshot(page, 'pay-signed-out.png');

    await signIn.click();
    await page.locator('#login-email').fill(email('guest'));
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/pay`));
    await expect(page).toHaveURL(new RegExp(`sessionId=${sessionId}`));
    await expect(page).toHaveURL(/adults=2/);
    const image = page.locator('img[alt^="Static PromptPay QR"]');
    await expect(image).toHaveAttribute(
      'src',
      new RegExp(`/object/sign/${BUCKET}/${objectPath}\\?token=`),
    );
    await expect
      .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    await expect(page.getByText('x-xxxx-xxxxx-12-3')).toBeVisible();
    await expect(page.getByText(NATIONAL_ID)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy ID' })).toHaveCount(0);
    await image.scrollIntoViewIfNeeded();
    await screenshot(page, 'pay-signed-in-national-id.png');

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save QR' }).click();
    expect((await download).suggestedFilename()).toBe(`promptpay-${slug}.png`);
    expect(errors).toEqual([]);
  });
});
