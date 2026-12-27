import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PNG } from 'pngjs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import th from '../../shared/i18n/locales/th/booking';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';
const BUCKET = 'promptpay-qrs-private';

// Any picture will do: the QR is not read, and the Slip Check is off
function picture(): Buffer {
  const png = new PNG({ width: 210, height: 210 });
  for (let at = 0; at < png.data.length; at += 4) {
    const dark = Math.floor(at / 40) % 2 === 0;
    png.data.fill(dark ? 20 : 255, at, at + 3);
    png.data[at + 3] = 255;
  }
  return PNG.sync.write(png);
}

test.describe('Booking in Thai (#666)', () => {
  let admin: SupabaseClient;
  const token = crypto.randomBytes(3).toString('hex');
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const email = (role: string) => `e2e-thai-${role}-${token}@goooodstuff.test`;
  const freeSlug = `thai-free-${token}`;
  const paidSlug = `thai-paid-${token}`;
  const userIds: string[] = [];
  const listingIds: string[] = [];
  let studioId = '';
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

  async function createListing(slug: string, fields: Record<string, unknown>) {
    const listing = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Pottery ${slug}`,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        status: 'published',
        ...fields,
      })
      .select('id')
      .single();
    if (listing.error) throw new Error(listing.error.message);
    listingIds.push(listing.data.id);
    const start = Date.now() + 3 * 86_400_000;
    const session = await admin.from('sessions').insert({
      listing_id: listing.data.id,
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + 7_200_000).toISOString(),
      capacity: 8,
    });
    if (session.error) throw new Error(session.error.message);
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
        name: `Thai Booking Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studio.error) throw new Error(studio.error.message);
    studioId = studio.data.id;
    await createListing(freeSlug, { price: 0 });
    await createListing(paidSlug, {
      price: 950,
      promptpay_qr_url: `${SUPABASE_URL}/storage/v1/object/authenticated/${BUCKET}/${objectPath}`,
      promptpay_account_name: 'Somsri J.',
    });
  });

  test.afterAll(async () => {
    await admin.from('bookings').delete().eq('studio_id', studioId);
    for (const id of listingIds) {
      await admin.from('sessions').delete().eq('listing_id', id);
      await admin.from('listings').delete().eq('id', id);
    }
    await admin.from('studios').delete().eq('id', studioId);
    await admin.storage.from(BUCKET).remove([objectPath]);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  test('a Guest books a Free and a Paid Listing from start to Ticket', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      locale: 'th-TH',
      viewport: { width: 390, height: 844 },
    });
    // The Vite dev server has no Worker, so the flag answer is given here
    await context.route('**/api/flags', (route) =>
      route.fulfill({
        json: { 'thai-language': true, 'slip-check': false },
      }),
    );
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    const step = async (name: string) => {
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `horizontal scroll on ${name}`,
      ).toBe(true);
      if (!SCREENSHOT_DIR) return;
      fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `th-${name}.png`),
        fullPage: true,
      });
    };
    const button = (name: string) =>
      page.getByRole('button', { name, exact: true });

    await page.goto('/login');
    await page.locator('#login-email').fill(email('guest'));
    await page.locator('#login-password').fill(password);
    await page.locator('form button[type="submit"]').click();
    await expect(page).not.toHaveURL(/\/login/);

    for (const [kind, slug] of [
      ['free', freeSlug],
      ['paid', paidSlug],
    ] as const) {
      await page.goto(`/listings/${slug}/book`);
      await expect(
        page.getByRole('heading', { name: th.date.title }),
      ).toBeVisible();
      await step(`${kind}-1-date`);
      await button(th.date.continue).click();

      await expect(
        page.getByRole('heading', { name: th.review.title }),
      ).toBeVisible();
      await page.locator('#booking-guest-contact').fill('089-555-0142');
      await step(`${kind}-2-review`);

      if (kind === 'free') {
        await button(th.review.confirmFree).click();
        await expect(
          page.getByRole('heading', { name: th.ticket.headerGoing }),
        ).toBeVisible();
      } else {
        await button(th.review.proceed).click();
        await expect(page.locator('img[src*="/object/sign/"]')).toBeVisible();
        await page.locator('input[type="file"]').setInputFiles({
          name: 'slip.png',
          mimeType: 'image/png',
          buffer: picture(),
        });
        await expect(
          page.getByRole('img', { name: th.slip.preview }),
        ).toBeVisible();
        await step(`${kind}-3-pay`);
        await page
          .getByRole('button', { name: th.pay.submit.split('{{')[0].trim() })
          .click();
        await expect(
          page.getByRole('heading', { name: th.ticket.headerPending }),
        ).toBeVisible();
      }
      await step(`${kind}-4-ticket`);
    }

    await page.goto('/bookings');
    await expect(
      page.getByRole('heading', { name: th.bookings.title }),
    ).toBeVisible();
    await expect(page.getByText(`Pottery ${paidSlug}`)).toBeVisible();
    await step('my-bookings');
    expect(errors).toEqual([]);
    await context.close();
  });
});
