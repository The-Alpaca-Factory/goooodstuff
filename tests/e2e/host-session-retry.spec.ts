import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import {
  createClient,
  type Session as SupabaseSession,
} from '@supabase/supabase-js';
import type { Browser, Page } from '@playwright/test';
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

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const bangkok = (iso: string) => {
  const shifted = new Date(Date.parse(iso) + 7 * HOUR).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
};

const at = (days: number, time = '10:00') => {
  const { date } = bangkok(new Date(Date.now() + days * DAY).toISOString());
  return new Date(`${date}T${time}:00+07:00`).toISOString();
};

const format12Hour = (hhmm: string) => {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${mStr} ${period}`;
};

// "Fri 15 Jan", the start of the label of a date in the editor
const label = (iso: string) => {
  const d = new Date(Date.parse(iso) + 7 * HOUR);
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()];
  const month = d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
  return `${day} ${d.getUTCDate()} ${month} ${d.getUTCFullYear()}`;
};

test.describe('Saving Sessions again in the same form', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const run = crypto.randomBytes(4).toString('hex');
  const userIds: string[] = [];
  const listingIds: string[] = [];
  let studioId = '';
  let session: SupabaseSession;
  let count = 0;

  async function createUser(prefix: string) {
    const email = `e2e-${prefix}-${crypto.randomBytes(4).toString('hex')}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: 'Retry Host' },
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    userIds.push(data.user.id);
    const client = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const signedIn = await client.auth.signInWithPassword({ email, password });
    if (!signedIn.data.session) {
      throw new Error(`signIn: ${signedIn.error?.message}`);
    }
    return { id: data.user.id, client, session: signedIn.data.session };
  }

  test.beforeAll(async () => {
    const host = await createUser('retry-host');
    session = host.session;
    await admin
      .from('profiles')
      .update({
        onboarding_completed: true,
        contact_phone_or_line: '081-234-5678',
      })
      .eq('id', host.id);
    const { data, error } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Retry Studio ${run}`,
        bio: 'E2E studio',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`studio: ${error?.message}`);
    studioId = data.id;
  });

  test.afterAll(async () => {
    await admin.from('bookings').delete().eq('studio_id', studioId);
    for (const id of listingIds) {
      await admin.from('sessions').delete().eq('listing_id', id);
      await admin.from('listings').delete().eq('id', id);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  async function createListing(starts: string[]) {
    count += 1;
    const slug = `retry-${run}-${count}`;
    const { data, error } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Retry Class ${run} ${count}`,
        tagline: 'Retry',
        category: 'Craft',
        categories: ['Craft'],
        neighborhood: 'Ari',
        meeting_point: 'Studio',
        google_maps_url: 'https://maps.app.goo.gl/e2e-retry',
        price: 0,
        duration_hours: 2,
        max_group_size: 6,
        cancellation_policy: 'free_24h',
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
        status: 'published',
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`listing: ${error?.message}`);
    const id = data.id as string;
    listingIds.push(id);
    const inserted = await admin.from('sessions').insert(
      starts.map((startsAt) => ({
        listing_id: id,
        starts_at: startsAt,
        ends_at: new Date(Date.parse(startsAt) + 2 * HOUR).toISOString(),
        capacity: 6,
        status: 'open',
      })),
    );
    if (inserted.error) throw new Error(inserted.error.message);
    const sessions = async () =>
      (
        await admin
          .from('sessions')
          .select('*')
          .eq('listing_id', id)
          .order('starts_at')
      ).data!;
    const saved = async () =>
      (await sessions()).map((s) => [
        new Date(s.starts_at).toISOString(),
        s.capacity,
      ]);
    return { id, slug, sessions, saved };
  }

  async function bookAndCancel(sessionId: string) {
    const guest = await createUser('retry-guest');
    const booked = await guest.client.rpc('create_free_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: 'Guest',
      p_guest_contact: '081-000-0000',
    });
    if (booked.error) throw new Error(booked.error.message);
    const cancelled = await guest.client.rpc('guest_cancel_booking', {
      p_booking_id: (booked.data as { id: string }).id,
    });
    if (cancelled.error) throw new Error(cancelled.error.message);
  }

  const errors: string[] = [];

  async function open(browser: Browser, slug: string) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/host/${slug}/edit?step=dates`);
    await expect(page.getByText('Scheduled sessions')).toBeVisible();
    return page;
  }

  async function add(page: Page, iso: string) {
    const title = page.getByText(/^[A-Z][a-z]+ \d{4}$/);
    const shown = new Date(`1 ${await title.innerText()} UTC`);
    const date = new Date(Date.parse(iso) + 7 * HOUR);
    const months =
      (date.getUTCFullYear() - shown.getUTCFullYear()) * 12 +
      date.getUTCMonth() -
      shown.getUTCMonth();
    const arrow = page.getByRole('button', {
      name: months < 0 ? 'Previous month' : 'Next month',
    });
    for (let i = 0; i < Math.abs(months); i++) await arrow.click();
    await page
      .getByLabel('Month calendar')
      .getByRole('button', { name: String(date.getUTCDate()), exact: true })
      .click();
    await page.getByRole('button', { name: 'Add time', exact: true }).click();
    await page
      .getByRole('button', {
        name: format12Hour(bangkok(iso).time),
        exact: true,
      })
      .click();
    await page
      .getByRole('button', { name: 'Apply times', exact: true })
      .click();
  }

  const remove = async (page: Page, iso: string) => {
    await page
      .locator('[data-wizard-step="dates"] button')
      .filter({ hasText: new RegExp(`^${label(iso)}\\s*\\(`) })
      .click();
    await page
      .getByRole('button', {
        name: new RegExp(`^Remove ${bangkok(iso).time} on ${label(iso)}`),
      })
      .click();
  };

  const goToPreview = async (page: Page) => {
    // dates (10) -> pricing (11) -> discounts (12) -> payment (13) -> preview (14)
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
  };

  const editSchedule = (page: Page) =>
    page.getByRole('button', { name: 'Edit Schedule', exact: true }).click();

  const save = (page: Page) =>
    page.getByRole('button', { name: 'Save changes', exact: true }).click();

  const saved = async (page: Page) => {
    await save(page);
    await expect(page).toHaveURL(/\/host$/);
    await expect(page.getByText('Workshop changes published')).toBeVisible();
  };

  const failed = async (page: Page) => {
    await save(page);
    await expect(
      page.getByText(/Could not remove the session on/),
    ).toBeVisible();
  };

  test('the Host can change or remove a date that a failed save added', async ({
    browser,
  }) => {
    const [a, b, c, d] = [at(3), at(4), at(6), at(7)];
    const listing = await createListing([a, b]);
    const page = await open(browser, listing.slug);
    // Sessions are removed last, so a lost removal leaves a save that failed part way
    const removeRoute = '**/rest/v1/rpc/host_remove_session*';
    await page.route(removeRoute, (route) => route.abort());

    await remove(page, a);
    await add(page, c);
    await goToPreview(page);
    await failed(page);
    // A second failure in a row, with another new date
    await editSchedule(page);
    await add(page, d);
    await goToPreview(page);
    await failed(page);
    await editSchedule(page);
    await remove(page, c);
    await add(page, a);
    // Step 11: Pricing -> lower capacity from 6 to 5
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Decrease capacity' }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.unroute(removeRoute);
    await saved(page);

    expect(await listing.saved()).toEqual([
      [a, 5],
      [b, 5],
      [d, 5],
    ]);
    await page.context().close();
  });

  test('the Host can remove a date that has only a cancelled Booking', async ({
    browser,
  }) => {
    const [a, b, c] = [at(3), at(4), at(6)];
    const listing = await createListing([a, b]);
    await bookAndCancel((await listing.sessions())[0].id);
    const page = await open(browser, listing.slug);

    await remove(page, a);
    await add(page, c);
    await goToPreview(page);
    await saved(page);

    expect((await listing.sessions()).map((s) => s.status)).toEqual([
      'cancelled',
      'open',
      'open',
    ]);
    await page.context().close();
  });

  test('the Host can remove a date whose insert gave no answer', async ({
    browser,
  }) => {
    const [a, c] = [at(3), at(6)];
    const listing = await createListing([a]);
    const page = await open(browser, listing.slug);
    let lost = false;
    await page.route('**/rest/v1/sessions*', async (route) => {
      if (route.request().method() !== 'POST' || lost) return route.fallback();
      lost = true;
      // The database takes the insert, and the answer never arrives
      await route.fetch();
      await route.abort();
    });

    await add(page, c);
    await goToPreview(page);
    await save(page);
    await expect(
      page.getByText('Could not connect. Check your connection and try again.'),
    ).toBeVisible();
    expect(await listing.saved()).toHaveLength(2);
    await editSchedule(page);
    await remove(page, c);
    await goToPreview(page);
    await saved(page);

    expect(await listing.saved()).toEqual([[a, 6]]);
    await page.context().close();
  });

  test('saves a date added again after another tab deleted it', async ({
    browser,
  }) => {
    const [a, b, c] = [at(3), at(4), at(5)];
    const listing = await createListing([a, b, c]);
    const page = await open(browser, listing.slug);
    const [first, second] = await listing.sessions();
    await admin.from('sessions').delete().in('id', [first.id, second.id]);

    // Removed and added again. The untouched date stays gone
    await remove(page, a);
    await add(page, a);
    await goToPreview(page);
    await saved(page);

    expect(await listing.saved()).toEqual([
      [a, 6],
      [c, 6],
    ]);
    await page.context().close();
  });

  test('refuses a time that has passed, at Apply and again at save', async ({
    browser,
  }) => {
    const listing = await createListing([at(2)]);
    // The page clock starts today at 09:00 Bangkok, so 10:00 has not passed yet
    const nine = new Date(at(0, '09:00'));
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install({ time: nine });
    await page.goto(`/host/${listing.slug}/edit?step=dates`);
    await expect(page.getByText('Scheduled sessions')).toBeVisible();
    const before = await listing.saved();
    const datePills = page
      .locator('[data-wizard-step="dates"] button')
      .filter({ hasText: /\(\d+\)/ });

    await add(page, at(0, '10:00'));
    await expect(datePills).toHaveCount(2);
    await goToPreview(page);
    await page.clock.fastForward(2 * HOUR);
    await save(page);
    const passed = page.getByText(
      '10:00 today has already passed. Remove it to save.',
    );
    await expect(passed).toBeVisible();
    expect(await listing.saved()).toEqual(before);

    await remove(page, at(0, '10:00'));
    await expect(datePills).toHaveCount(1);
    await add(page, at(0, '10:00'));
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(
      page.getByRole('alert').getByText(/10:00 today has already passed\./),
    ).toBeVisible();
    await remove(page, at(0, '10:00'));
    await expect(datePills).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    if (SCREENSHOT_DIR) {
      await page
        .getByText('Scheduled sessions')
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'past-time-refused.png'),
      });
    }
    await goToPreview(page);
    await saved(page);
    expect(await listing.saved()).toEqual(before);
    expect(errors).toEqual([]);
    await context.close();
  });
});
