import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { type Browser, type BrowserContext, type Page } from '@playwright/test';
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
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() ?? '';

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
  client: SupabaseClient;
}

async function createUser(
  admin: SupabaseClient,
  label: string,
  name: string,
): Promise<TestUser> {
  const token = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const email = `e2e-full-${label}-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  await admin
    .from('profiles')
    .update({
      display_name: name,
      onboarding_completed: true,
      contact_phone_or_line: '081-234-5678',
    })
    .eq('id', data.user.id);
  const client = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
  const { data: signedIn, error: signInError } =
    await client.auth.signInWithPassword({ email, password });
  if (signInError || !signedIn.session) {
    throw new Error(`signIn: ${signInError?.message}`);
  }
  return { id: data.user.id, session: signedIn.session, client };
}

test.describe('The Host marks a Session Full and reopens it (#495)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `mark-full-${run}`;
  const title = `Mark Full Class ${run}`;
  let host: TestUser;
  let guest: TestUser;
  let studioId = '';
  let listingId = '';
  const contexts: BrowserContext[] = [];
  const errors: string[] = [];

  async function addSession(day: number, booked = 0): Promise<string> {
    const start = new Date(Date.now() + day * 86_400_000);
    const capacity = 4;
    const { data, error } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
        capacity,
        booked_seats: booked,
        status: booked >= capacity ? 'full' : 'open',
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`session: ${error?.message}`);
    return data.id;
  }

  async function openAs(browser: Browser, user: TestUser): Promise<Page> {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    contexts.push(context);
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(user.session) },
    );
    const page = await context.newPage();
    page.on('console', (msg) => {
      // The local PostgREST rejects the apikey query parameter of the preload fetch with a 400
      const local = msg.location().url.includes('apikey=');
      if (msg.type() === 'error' && !local) errors.push(msg.text());
    });
    page.on('pageerror', (err) => errors.push(err.message));
    return page;
  }

  async function screenshot(page: Page, name: string) {
    if (!SCREENSHOT_DIR) return;
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, name),
      animations: 'disabled',
    });
  }

  const dates = (page: Page) =>
    page.getByRole('region', { name: 'Filter by session date' });
  const markButton = (page: Page) =>
    page.getByRole('button', { name: 'Mark as Full', exact: true });
  const reopenButton = (page: Page) =>
    page.getByRole('button', { name: 'Reopen', exact: true });
  const overflow = (page: Page) =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

  test.beforeAll(async () => {
    host = await createUser(admin, 'host', 'Mint Host');
    guest = await createUser(admin, 'guest', 'Somchai Guest');
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Mark Full Studio ${run}`,
        bio: 'E2E studio for Mark as Full',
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
        title,
        tagline: 'Free class',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        price: 0,
        duration_hours: 2,
        max_group_size: 4,
        cancellation_policy: 'free_24h',
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id;
  });

  test.afterAll(async () => {
    for (const context of contexts) await context.close().catch(() => {});
    if (studioId)
      await admin.from('bookings').delete().eq('studio_id', studioId);
    if (listingId) {
      await admin.from('sessions').delete().eq('listing_id', listingId);
      await admin.from('listings').delete().eq('id', listingId);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const user of [host, guest]) {
      if (user) await admin.auth.admin.deleteUser(user.id);
    }
  });

  test('a Guest cannot book a marked Session, and can after Reopen', async ({
    browser,
  }) => {
    const sessionId = await addSession(5);
    await addSession(6, 4);

    const guestPage = await openAs(browser, guest);
    await guestPage.goto(`/listings/${slug}`);
    const upcoming = guestPage.getByRole('region', {
      name: 'Upcoming sessions',
    });
    await expect(upcoming.getByRole('link')).toHaveCount(1);

    const hostPage = await openAs(browser, host);
    let changes = 0;
    hostPage.on('request', (request) => {
      if (request.url().includes('/rpc/host_set_session_full')) changes += 1;
    });
    await hostPage.goto(`/host/${slug}/guests`);
    await expect(
      hostPage.getByText('Pick a date to mark a Session Full or reopen it.'),
    ).toBeVisible();
    await expect(hostPage.getByText('Cancel Session')).toHaveCount(0);
    await screenshot(hostPage, 'host-all-dates.png');
    await dates(hostPage).getByRole('button').nth(1).click();
    await expect(markButton(hostPage)).toBeVisible();
    await screenshot(hostPage, 'host-open.png');

    await markButton(hostPage).dblclick();
    await expect(reopenButton(hostPage)).toBeEnabled();
    await expect(hostPage.getByText('Full · marked by you')).toBeVisible();
    await expect(hostPage.getByText('Session marked Full')).toBeVisible();
    expect(changes).toBe(1);
    expect(await overflow(hostPage)).toBe(0);
    await screenshot(hostPage, 'host-marked.png');

    await guestPage.reload();
    await expect(upcoming.getByText('Sold out')).toHaveCount(2);
    await expect(upcoming.getByRole('link')).toHaveCount(0);
    await upcoming.scrollIntoViewIfNeeded();
    await screenshot(guestPage, 'guest-sold-out.png');
    await guestPage.goto(`/listings/${slug}/review?sessionId=${sessionId}`);
    await expect(
      guestPage.getByRole('button', { name: 'SESSION SOLD OUT' }),
    ).toBeDisabled();
    const refused = await guest.client.rpc('create_free_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Somchai Guest',
      p_guest_contact: '081-234-5678',
    });
    expect(refused.error).not.toBeNull();

    await hostPage.context().setOffline(true);
    await expect(reopenButton(hostPage)).toBeDisabled();
    await expect(
      hostPage.getByText('Reconnect to change a Session.'),
    ).toBeVisible();
    await screenshot(hostPage, 'host-offline.png');
    await hostPage.context().setOffline(false);

    await reopenButton(hostPage).click();
    await expect(markButton(hostPage)).toBeEnabled();
    await expect(hostPage.getByText('Full · marked by you')).toHaveCount(0);

    await guestPage.goto(`/listings/${slug}`);
    await upcoming.getByRole('link').click();
    await guestPage.getByRole('button', { name: 'CONTINUE' }).click();
    await guestPage
      .getByRole('button', { name: 'CONFIRM FREE BOOKING' })
      .click();
    await expect(guestPage).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    expect(errors).toEqual([]);
  });

  test('a sold-out Session stays Full after Reopen, and says so', async ({
    browser,
  }) => {
    await admin.from('bookings').delete().eq('studio_id', studioId);
    await admin.from('sessions').delete().eq('listing_id', listingId);
    await addSession(7, 4);

    const page = await openAs(browser, host);
    await page.goto(`/host/${slug}/guests`);
    await dates(page).getByRole('button').nth(1).click();
    await expect(page.getByText('Full · sold out')).toBeVisible();
    await markButton(page).click();
    await expect(page.getByText('Full · marked by you')).toBeVisible();

    await reopenButton(page).click();
    await expect(
      page.getByText('Reopened · still Full until Seats are released'),
    ).toBeVisible();
    await expect(page.getByText('Full · sold out')).toBeVisible();
    await expect(markButton(page)).toBeEnabled();
    expect(await overflow(page)).toBe(0);
    await screenshot(page, 'host-reopened-sold-out.png');
    expect(errors).toEqual([]);
  });
});
