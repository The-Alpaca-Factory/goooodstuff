import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BrowserContext, Page } from '@playwright/test';
import th from '../../shared/i18n/locales/th/booking';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;
const DAY_MS = 24 * 60 * 60 * 1000;
const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

async function waitForControl(page: Page) {
  await expect
    .poll(
      () =>
        page
          .evaluate(async () => {
            await navigator.serviceWorker.ready;
            return navigator.serviceWorker.controller !== null;
          })
          .catch(() => false),
      { timeout: 30_000 },
    )
    .toBe(true);
}

// The raw text of the saved copy, or null when there is none
async function readCopy(page: Page): Promise<string | null> {
  return page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        const open = indexedDB.open('goooodstuff_offline', 1);
        open.onupgradeneeded = () => {
          open.result.createObjectStore('copy');
        };
        open.onerror = () => resolve(null);
        open.onsuccess = () => {
          const db = open.result;
          const get = db
            .transaction('copy', 'readonly')
            .objectStore('copy')
            .get('bookings');
          get.onsuccess = () => {
            db.close();
            resolve(get.result ? JSON.stringify(get.result) : null);
          };
          get.onerror = () => resolve(null);
        };
      }),
  );
}

test.describe('Offline Tickets (#447)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const userIds: string[] = [];
  const NOTE = `allergic-${run}`;
  const HOST_CONTACT = `line @host${run}`;
  let studioId = '';
  let listingId = '';
  let sessionId = '';
  const slug = `offline-ticket-${run}`;
  let guestSession: { user: { id: string } } & Record<string, unknown>;
  let otherSession: unknown;
  let guestClient: SupabaseClient;
  const bookingIds: string[] = [];
  const codes: string[] = [];

  async function newUser(label: string) {
    const email = `e2e-offtk-${label}-${run}@goooodstuff.test`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`user: ${error?.message}`);
    userIds.push(data.user.id);
    await admin
      .from('profiles')
      .update({ display_name: `Guest ${label}`, onboarding_completed: true })
      .eq('id', data.user.id);
    const client = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const { data: signedIn, error: signInError } =
      await client.auth.signInWithPassword({ email, password });
    if (signInError || !signedIn.session) throw new Error('sign in');
    return { id: data.user.id, session: signedIn.session, client };
  }

  async function book(client: SupabaseClient = guestClient) {
    const note = NOTE;
    const { data, error } = await client.rpc('create_free_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Offline Guest',
      p_guest_contact: '089-555-0142',
      p_guest_note: note,
    });
    if (error) throw new Error(`booking: ${error.message}`);
    const row = data as { id: string; ticket_code: string };
    bookingIds.push(row.id);
    codes.push(row.ticket_code);
    return row;
  }

  test.beforeAll(async () => {
    const host = await newUser('host');
    const guest = await newUser('guest');
    const other = await newUser('other');
    guestSession = guest.session as never;
    otherSession = other.session;
    guestClient = guest.client;
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Offline Ticket Studio ${run}`,
        bio: 'E2E studio',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
        host_contact: HOST_CONTACT,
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
        title: `Offline Ticket Class ${run}`,
        tagline: 'Offline test',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        google_maps_url: 'https://maps.app.goo.gl/offline-ticket',
        price: 0,
        duration_hours: 2,
        max_group_size: 10,
        status: 'published',
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id;
    const start = new Date(Date.now() + 3 * DAY_MS);
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
        capacity: 10,
        status: 'open',
      })
      .select('id')
      .single();
    if (sessionError || !session)
      throw new Error(`session: ${sessionError?.message}`);
    sessionId = session.id;
  });

  test.afterAll(async () => {
    if (studioId)
      await admin.from('bookings').delete().eq('studio_id', studioId);
    if (sessionId) await admin.from('sessions').delete().eq('id', sessionId);
    if (listingId) await admin.from('listings').delete().eq('id', listingId);
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  async function guestContext(
    browser: import('@playwright/test').Browser,
    session: unknown = guestSession,
  ): Promise<BrowserContext> {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'allow',
    });
    await context.addInitScript(
      ({ key, serialized }) => {
        // Only a fresh context starts signed in: a reload must keep what the app saved
        if (!window.localStorage.getItem(key)) {
          window.localStorage.setItem(key, serialized);
        }
      },
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
    return context;
  }

  async function openTicketOnline(page: Page, bookingId: string) {
    await page.goto('/discover');
    await waitForControl(page);
    await page.goto(`/booking/${bookingId}/ticket`);
    await expect(
      page.getByRole('heading', { name: "You're going!" }),
    ).toBeVisible();
    await expect.poll(() => readCopy(page)).toContain(bookingId);
  }

  test('opens the same Ticket and QR offline after the page is closed and opened again', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    const qrBefore = await page.locator('svg[role="img"]').innerHTML();
    await expect(page.getByText(booking.ticket_code)).toBeVisible();
    await page.close();

    await context.setOffline(true);
    const restarted = await context.newPage();
    await restarted.goto(`/booking/${booking.id}/ticket`);
    await expect(restarted.getByTestId('offline-copy-notice')).toContainText(
      'Saved copy, updated',
    );
    await expect(
      restarted.getByText(booking.ticket_code).first(),
    ).toBeVisible();
    expect(await restarted.locator('svg[role="img"]').innerHTML()).toBe(
      qrBefore,
    );
    await expect(restarted.getByTestId('offline-host-contact')).toHaveText(
      HOST_CONTACT,
    );
    await expect(
      restarted.getByRole('link', { name: /meeting point map/ }),
    ).toHaveAttribute('href', 'https://maps.app.goo.gl/offline-ticket');
    // No horizontal scroll at 390 px
    expect(
      await restarted.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await context.close();
  });

  test('a Ticket saved in English shows in Thai after a language change, also offline (#666)', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await page.close();

    await context.setOffline(true);
    // What a switch to Thai leaves on the device: the choice, and that the setting is on
    await context.addCookies([
      {
        name: 'goooodstuff_lang',
        value: 'th',
        url: test.info().project.use.baseURL!,
      },
    ]);
    await context.addInitScript(() =>
      window.localStorage.setItem('goooodstuff_language', '{"on":true}'),
    );
    const restarted = await context.newPage();
    await restarted.goto(`/booking/${booking.id}/ticket`);
    await expect(
      restarted.getByRole('heading', { name: th.ticket.headerGoing }),
    ).toBeVisible();
    await expect(restarted.getByText(th.ticket.show)).toBeVisible();
    await expect(
      restarted.getByText(booking.ticket_code).first(),
    ).toBeVisible();
    await restarted.goto('/bookings');
    await expect(
      restarted.getByRole('heading', { name: th.bookings.title }),
    ).toBeVisible();
    await expect(restarted.getByText(th.ticket.open).first()).toBeVisible();
    await context.close();
  });

  test('also works when the access token is too old and cannot be refreshed', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await page.evaluate((key) => {
      const saved = JSON.parse(window.localStorage.getItem(key) ?? '{}');
      saved.expires_at = Math.floor(Date.now() / 1000) - 3600;
      saved.access_token = 'expired.token.value';
      window.localStorage.setItem(key, JSON.stringify(saved));
    }, STORAGE_KEY);
    await page.close();

    await context.setOffline(true);
    const restarted = await context.newPage();
    await restarted.goto(`/booking/${booking.id}/ticket`);
    await expect(restarted.getByTestId('offline-copy-notice')).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      restarted.getByText(booking.ticket_code).first(),
    ).toBeVisible();
    await expect(restarted.locator('svg[role="img"]')).toBeVisible();
    await restarted.goto('/bookings');
    await expect(restarted.getByText(booking.ticket_code).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(restarted.getByTestId('offline-copy-notice')).toBeVisible();
    await context.close();
  });

  test('holds no guest note, guest name, contact or Transfer Slip path', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    const copy = (await readCopy(page)) ?? '';
    for (const secret of [
      NOTE,
      'Offline Guest',
      '089-555-0142',
      'transfer_slip',
      'token=',
      'slips/',
    ]) {
      expect(copy).not.toContain(secret);
    }
    await context.close();
  });

  test('a Booking cancelled on the server is not valid after the next online load', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await admin
      .from('bookings')
      .update({ status: 'cancelled' })
      .eq('id', booking.id);
    await page.goto('/bookings');
    await expect
      .poll(async () => (await readCopy(page)) ?? '')
      .not.toContain(booking.id);
    await page.close();

    await context.setOffline(true);
    const restarted = await context.newPage();
    await restarted.goto(`/booking/${booking.id}/ticket`);
    await expect(restarted.locator('svg[role="img"]')).toHaveCount(0);
    await expect(restarted.getByTestId('offline-screen')).toBeVisible();
    await context.close();
  });

  test('the copy is kept after a network error', async ({ browser }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await page.route('**/rest/v1/bookings*', (route) => route.abort('failed'));
    await page.reload();
    await expect(page.getByTestId('offline-copy-notice')).toBeVisible();
    expect(await readCopy(page)).toContain(booking.id);
    await context.close();
  });

  test('the copy is deleted on sign-out', async ({ browser }) => {
    // Signing out ends every session of the User on the server, so this test has its own
    const own = await newUser('signout');
    const booking = await book(own.client);
    const context = await guestContext(browser, own.session);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await page.goto('/bookings');
    await page.getByRole('button', { name: 'Open menu' }).click();
    await page.getByRole('link', { name: 'My Profile' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect.poll(() => readCopy(page)).toBeNull();
    await context.close();
  });

  test('the copy is deleted when another User is signed in on a cold start', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await page.evaluate(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(otherSession) },
    );
    await page.reload();
    await expect
      .poll(async () => (await readCopy(page)) ?? '')
      .not.toContain(booking.id);
    await context.close();
  });

  test('the copy is deleted when the server says the session is invalid', async ({
    browser,
  }) => {
    // Ending a session removes it on the server too, so this test has its own User
    const own = await newUser('invalid');
    const booking = await book(own.client);
    const context = await guestContext(browser, own.session);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await page.route('**/auth/v1/user', (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'user_not_found', message: 'gone' }),
      }),
    );
    await page.reload();
    await expect.poll(() => readCopy(page)).toBeNull();
    await context.close();
  });

  test('keeps the Guest signed in for online pages when IndexedDB is missing', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    await context.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { value: undefined });
    });
    const page = await context.newPage();
    await page.goto(`/booking/${booking.id}/ticket`);
    await expect(
      page.getByRole('heading', { name: "You're going!" }),
    ).toBeVisible();
    await expect(page.getByText(booking.ticket_code).first()).toBeVisible();
    await context.close();
  });

  test('with a weak signal (the phone says online, nothing gets through) and an old token, the saved Ticket shows within about 5 seconds', async ({
    browser,
  }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    await openTicketOnline(page, booking.id);
    await page.evaluate((key) => {
      const saved = JSON.parse(window.localStorage.getItem(key) ?? '{}');
      saved.expires_at = Math.floor(Date.now() / 1000) - 3600;
      saved.access_token = 'expired.token.value';
      window.localStorage.setItem(key, JSON.stringify(saved));
    }, STORAGE_KEY);
    // navigator.onLine stays true and the app's own health route answers; every Supabase request fails
    await context.route(`${SUPABASE_URL}/**`, (route) => route.abort('failed'));
    await page.close();

    const restarted = await context.newPage();
    await restarted.goto(`/booking/${booking.id}/ticket`);
    expect(await restarted.evaluate(() => navigator.onLine)).toBe(true);
    await expect(restarted.getByTestId('offline-copy-notice')).toBeVisible({
      timeout: 5_000,
    });
    await expect(
      restarted.getByText(booking.ticket_code).first(),
    ).toBeVisible();
    await context.close();
  });

  test('goooodstuff_poc_v1 is not touched', async ({ browser }) => {
    const booking = await book();
    const context = await guestContext(browser);
    const page = await context.newPage();
    const readPoc = () =>
      page.evaluate(() => window.localStorage.getItem('goooodstuff_poc_v1'));
    await openTicketOnline(page, booking.id);
    // The profile loads into this key after sign-in; wait until it settles, then use the saved copy offline
    let before = await readPoc();
    await expect
      .poll(async () => {
        const now = await readPoc();
        const same = now === before;
        before = now;
        return same;
      })
      .toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('offline-copy-notice')).toBeVisible();
    expect(await readPoc()).toBe(before);
    await context.close();
  });
});
