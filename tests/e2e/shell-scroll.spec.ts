import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';
const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error('Tab never reached the field');
}

async function expectStillShell(page: Page, name: string) {
  const shell = await page.evaluate(() => {
    const el = document.querySelector('#root > div > div') as HTMLElement;
    return {
      overflow: el.scrollHeight - el.clientHeight,
      scrollTop: el.scrollTop,
    };
  });
  if (SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${name}.png`) });
  }
  expect(shell).toEqual({ overflow: 0, scrollTop: 0 });
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({
    ratio: 1,
  });
}

test.describe('The app shell has nothing to scroll (#725)', () => {
  test.skip(!SERVICE_KEY, 'Needs a local Supabase with a service role key');

  const admin = createClient(
    SUPABASE_URL || 'http://x.test',
    SERVICE_KEY || 'none',
    CLIENT_OPTIONS,
  );
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `shell-scroll-${run}`;
  const userIds: string[] = [];
  let hostSession: unknown;
  let guestSession: unknown;
  let studioId = '';
  let listingId = '';
  let sessionId = '';
  let bookingId = '';

  async function createUser(role: string) {
    const email = `e2e-shell-${role}-${run}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Shell ${role}` },
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    userIds.push(data.user.id);
    await admin
      .from('profiles')
      .update({
        display_name: `Shell ${role}`,
        onboarding_completed: true,
        contact_phone_or_line: '081-234-5678',
      })
      .eq('id', data.user.id);
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const signedIn = await anon.auth.signInWithPassword({ email, password });
    if (!signedIn.data.session) throw new Error('sign in failed');
    return { id: data.user.id, session: signedIn.data.session as unknown };
  }

  test.beforeAll(async () => {
    const host = await createUser('host');
    const guest = await createUser('guest');
    hostSession = host.session;
    guestSession = guest.session;
    const studio = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Shell Studio ${run}`,
        bio: 'E2E studio',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        // A Venue card pushes the slip field below the fold
        host_contact: '081-234-5678',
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
        title: `Shell Class ${run}`,
        tagline: 'A class',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        google_maps_url: 'https://maps.app.goo.gl/e2e-shell',
        price: 500,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'non_refundable',
        promptpay_qr_url: 'https://example.com/promptpay.png',
        promptpay_id: '0812345678',
        promptpay_target_type: 'phone',
        promptpay_target: '0812345678',
        status: 'published',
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
        capacity: 4,
      })
      .select('id')
      .single();
    if (session.error) throw new Error(session.error.message);
    sessionId = session.data.id;
    // A failed Slip Check shows the panel that asks for another slip
    const booking = await admin
      .from('bookings')
      .insert({
        listing_id: listingId,
        studio_id: studioId,
        session_id: sessionId,
        guest_user_id: guest.id,
        guest_name: 'Shell guest',
        guest_contact: '081-234-5678',
        status: 'pending_verification',
        subtotal: 500,
        total: 500,
        unit_price_snapshot: 500,
        cancellation_policy_snapshot: 'non_refundable',
        ticket_code: `GS-${run.toUpperCase()}`,
      })
      .select('id')
      .single();
    if (booking.error) throw new Error(booking.error.message);
    bookingId = booking.data.id;
    const check = await admin.from('payment_verifications').insert({
      booking_id: bookingId,
      provider: 'stub',
      status: 'not_found',
    });
    if (check.error) throw new Error(check.error.message);
  });

  test.afterAll(async () => {
    if (listingId) {
      await admin.from('bookings').delete().eq('listing_id', listingId);
      await admin.from('sessions').delete().eq('listing_id', listingId);
      await admin.from('listings').delete().eq('id', listingId);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  async function signIn(page: Page, session: unknown) {
    await page
      .context()
      .addInitScript(
        ({ key, serialized }) => window.localStorage.setItem(key, serialized),
        { key: STORAGE_KEY, serialized: JSON.stringify(session) },
      );
  }

  test('Tab to the Transfer Slip field on the Pay page', async ({ page }) => {
    await signIn(page, guestSession);
    await page.goto(`/listings/${slug}/pay?sessionId=${sessionId}&adults=1`);
    const slip = page.getByLabel('Choose Transfer Slip image');
    await expect(slip).toBeAttached();
    await expectStillShell(page, 'pay-loaded');
    await tabTo(page, slip);
    await expectStillShell(page, 'pay');
  });

  test('Tab to the new slip field on the Ticket', async ({ page }) => {
    // A short phone puts the slip field below the fold
    await page.setViewportSize({ width: 390, height: 667 });
    await signIn(page, guestSession);
    await page.goto(`/booking/${bookingId}/ticket`);
    const slip = page.getByLabel('Choose a different Transfer Slip image');
    await expect(slip).toBeAttached();
    await expectStillShell(page, 'ticket-loaded');
    await tabTo(page, slip);
    await expectStillShell(page, 'ticket');
  });

  test.describe('in the installed app', () => {
    test.use({ hasTouch: true, isMobile: true });

    test('the Studio profile fields, with the keyboard open', async ({
      page,
    }) => {
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'standalone', { value: true }),
      );
      await signIn(page, hostSession);
      await page.goto('/host/studio');
      await expect(page.locator('#studio-profile-name')).toBeVisible();
      const fields = page.locator(
        'form input:not([type="file"]), form textarea',
      );
      await expectStillShell(page, 'studio-loaded');
      let tested = 0;
      for (let i = 0; i < (await fields.count()); i += 1) {
        const field = fields.nth(i);
        if (!(await field.isVisible()) || !(await field.isEditable())) continue;
        tested += 1;
        await page.setViewportSize({ width: 390, height: 844 });
        await field.tap();
        await page.setViewportSize({ width: 390, height: 500 });
        // The keyboard handler centres the focused field 300 ms after focus
        await page.waitForTimeout(800);
        await expectStillShell(page, `studio-field-${i}`);
        // Dismiss any open autocomplete listbox so it does not cover the next field
        await page.keyboard.press('Escape');
      }
      expect(tested).toBeGreaterThan(0);
    });
  });
});
