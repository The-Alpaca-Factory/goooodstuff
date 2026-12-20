import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  createClient,
  type Session as SupabaseSession,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;

// The Slip Check runs in the Worker, so it needs the built app behind `wrangler dev` (E2E_TARGET=worker)
// with FLAG_OVERRIDES=slip-check=true and SLIP_VERIFIER=stub in .dev.vars.
test.skip(
  process.env.E2E_TARGET !== 'worker',
  'The Slip Check needs the Worker (E2E_TARGET=worker)',
);

const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

// 1x1 PNG: no QR code, so the browser gate asks the Guest to send it to the Host anyway
const PLAIN_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

interface TestUser {
  id: string;
  session: SupabaseSession;
}

async function createUser(
  admin: SupabaseClient,
  label: string,
): Promise<TestUser> {
  const token = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const email = `e2e-slip-${label}-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `Slip ${label}` },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  await admin
    .from('profiles')
    .update({
      display_name: `Slip ${label}`,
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

test.describe('Slip Check with the stub verifier', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  let host: TestUser;
  let guest: TestUser;
  let studioId = '';
  let listingSlug = '';
  let listingId = '';
  const sessionIds: string[] = [];
  const userIds: string[] = [];

  async function addSession(day: number): Promise<string> {
    const start = new Date(Date.now() + (day + 3) * 86_400_000 + 4 * 3_600_000);
    const { data, error } = await admin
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
    if (error || !data) throw new Error(`session: ${error?.message}`);
    sessionIds.push(data.id);
    return data.id;
  }

  test.beforeAll(async () => {
    host = await createUser(admin, 'host');
    guest = await createUser(admin, 'guest');
    userIds.push(host.id, guest.id);

    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Slip Check Studio ${run}`,
        bio: 'E2E studio for the Slip Check',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio)
      throw new Error(`studio: ${studioError?.message}`);
    studioId = studio.id;

    listingSlug = `slip-check-${run}`;
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: `Slip Check Class ${run}`,
        tagline: 'Pay by PromptPay',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'free_24h',
        promptpay_qr_url: 'https://example.com/promptpay.png',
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
  });

  test.afterAll(async () => {
    if (studioId)
      await admin.from('bookings').delete().eq('studio_id', studioId);
    if (sessionIds.length)
      await admin.from('sessions').delete().in('id', sessionIds);
    if (listingId) await admin.from('listings').delete().eq('id', listingId);
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  async function payWithSlip(
    page: import('@playwright/test').Page,
    sessionId: string,
    slipName: string,
  ) {
    await page.goto(
      `/listings/${listingSlug}/pay?sessionId=${sessionId}&adults=1`,
    );
    await page
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: slipName,
        mimeType: 'image/png',
        buffer: PLAIN_PNG,
      });
    // No QR on the slip: the gate asks first, and never blocks a payment that already happened
    await expect(page.getByTestId('slip-gate-notice')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /SUBMIT TRANSFER SLIP/i }),
    ).toBeDisabled();
    await page.getByRole('button', { name: 'Send to host anyway' }).click();
    await page.getByRole('button', { name: /SUBMIT TRANSFER SLIP/i }).click();
    await expect(page).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    return page.url().split('/booking/')[1].split('/')[0];
  }

  async function guestPage(browser: import('@playwright/test').Browser) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(guest.session) },
    );
    return { context, page: await context.newPage() };
  }

  test('a clean pass confirms the Booking with no Host action', async ({
    browser,
  }) => {
    const { context, page } = await guestPage(browser);
    const sessionId = await addSession(1);
    const bookingId = await payWithSlip(page, sessionId, 'stub-200000.png');

    await expect(
      page.getByRole('heading', { name: "You're going!" }),
    ).toBeVisible({
      timeout: 45_000,
    });
    const { data: booking } = await admin
      .from('bookings')
      .select('status')
      .eq('id', bookingId)
      .single();
    expect(booking?.status).toBe('confirmed');
    const { data: rows } = await admin
      .from('payment_verifications')
      .select('status, provider_ref')
      .eq('booking_id', bookingId);
    expect(rows).toEqual([
      { status: 'passed', provider_ref: `STUB${bookingId}` },
    ]);

    const hostContext = await page
      .context()
      .browser()!
      .newContext({
        viewport: { width: 390, height: 844 },
      });
    await hostContext.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(host.session) },
    );
    const hostPage = await hostContext.newPage();
    await hostPage.goto(`/host/${listingSlug}/guests`);
    await expect(
      hostPage
        .getByTestId('slip-check-badge')
        .filter({ hasText: `Verified by bank · ref STUB${bookingId}` }),
    ).toBeVisible();
    await hostContext.close();
    await context.close();
  });

  test('an amount mismatch stays pending with both amounts for the Host', async ({
    browser,
  }) => {
    const { context, page } = await guestPage(browser);
    const sessionId = await addSession(2);
    const bookingId = await payWithSlip(page, sessionId, 'stub-200402.png');

    await expect(page.getByTestId('slip-check-failed')).toBeVisible({
      timeout: 45_000,
    });
    await expect(
      page.getByRole('heading', { name: 'Pending Host Verification' }),
    ).toBeVisible();
    const { data: booking } = await admin
      .from('bookings')
      .select('status')
      .eq('id', bookingId)
      .single();
    expect(booking?.status).toBe('pending_verification');
    const { data: rows } = await admin
      .from('payment_verifications')
      .select('status, reason, amount')
      .eq('booking_id', bookingId);
    expect(rows).toEqual([
      { status: 'mismatch', reason: 'Paid ฿400, expected ฿500', amount: 400 },
    ]);

    const hostContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await hostContext.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(host.session) },
    );
    const hostPage = await hostContext.newPage();
    await hostPage.goto(`/host/${listingSlug}/guests`);
    await expect(
      hostPage
        .getByTestId('slip-check-badge')
        .filter({ hasText: 'Paid ฿400, expected ฿500' }),
    ).toBeVisible();
    await hostContext.close();
    await context.close();
  });

  test('a receiver mismatch tells the Guest the Host will check, with no re-upload', async ({
    browser,
  }) => {
    const { context, page } = await guestPage(browser);
    const sessionId = await addSession(3);
    const bookingId = await payWithSlip(page, sessionId, 'stub-200401.png');

    await expect(page.getByTestId('slip-check-host-check')).toBeVisible({
      timeout: 45_000,
    });
    await expect(
      page.getByText('Your host will check this payment.'),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Upload a different slip' }),
    ).toHaveCount(0);

    const { data: rows } = await admin
      .from('payment_verifications')
      .select('status, raw_code')
      .eq('booking_id', bookingId);
    expect(rows).toEqual([{ status: 'mismatch', raw_code: '200401' }]);

    const hostContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await hostContext.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(host.session) },
    );
    const hostPage = await hostContext.newPage();
    await hostPage.goto(`/host/${listingSlug}/guests`);
    await expect(
      hostPage
        .getByTestId('slip-check-badge')
        .filter({ hasText: 'Paid to a different PromptPay than your QR' }),
    ).toBeVisible();
    await hostContext.close();
    await context.close();
  });
});
