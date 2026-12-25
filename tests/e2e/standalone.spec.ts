import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };
const VIEWPORT_HEIGHT = 844;
const PUBLIC_ROUTES = ['/onboarding', '/login', '/discover'];

async function expectInsideInsets(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  const result = await page.evaluate(
    ({ top, bottom, height }) => {
      const shell = document.querySelector('#root > div > div') as HTMLElement;
      // Anything the Guest can see in a safe area is content under the notch or the home indicator.
      const ys = [
        2,
        top / 2,
        top - 1,
        height - bottom,
        height - bottom / 2,
        height - 2,
      ];
      const intruders: string[] = [];
      for (const y of ys) {
        for (let x = 5; x < innerWidth; x += 20) {
          const hit = document.elementFromPoint(x, y);
          if (hit && hit !== shell && !hit.contains(shell)) {
            intruders.push(`${hit.tagName} at ${x},${y}`);
          }
        }
      }
      const controls = [
        ...document.querySelectorAll(
          '#root h1, #root button, #root a, #root input, #root [role="img"]',
        ),
      ].filter((el) => el.getBoundingClientRect().width > 0);
      return { intruders: intruders.slice(0, 5), controls: controls.length };
    },
    { top: INSETS.top, bottom: INSETS.bottom, height: VIEWPORT_HEIGHT },
  );
  expect(result.controls).toBeGreaterThan(0);
  expect(result.intruders).toEqual([]);
  await page.screenshot({ path: `test-results/safe-area-${name}.png` });
}

test.use({ hasTouch: true, isMobile: true });

test.describe('Installed app on a phone with a notch', () => {
  test('inputs, selects and text areas are at least 16px on a touch device', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('input').first().waitFor();
    await page.evaluate(() => {
      const select = document.createElement('select');
      const textarea = document.createElement('textarea');
      document.body.append(select, textarea);
    });
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('input, select, textarea')]
        .filter((el) => {
          const type = el.getAttribute('type');
          return !['checkbox', 'radio', 'range', 'file'].includes(type ?? '');
        })
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    );
    expect(sizes.length).toBeGreaterThan(2);
    for (const size of sizes) expect(size).toBeGreaterThanOrEqual(16);
  });

  for (const route of PUBLIC_ROUTES) {
    test(`no content under the safe areas on ${route}`, async ({
      page,
      context,
    }) => {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
      await page.goto(route);
      await expectInsideInsets(page, route.replace(/\//g, '-') || '-home');
    });
  }

  test('no content under the safe areas on the Gustav screen', async ({
    page,
    context,
  }) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
    // A paused clock keeps Gustav on screen
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(500);
    await page.goto('/');
    await page.getByText('Just a moment…').waitFor();
    await expectInsideInsets(page, 'gustav');
  });

  test('with zero insets the shell adds no padding', async ({ page }) => {
    await page.goto('/login');
    const padding = await page.evaluate(() => {
      const shell = document.querySelector('#root > div > div') as HTMLElement;
      const style = getComputedStyle(shell);
      return [style.paddingTop, style.paddingBottom];
    });
    expect(padding).toEqual(['0px', '0px']);
  });
});

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x.test').hostname.split('.')[0]}-auth-token`;
const NODE_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;
const DAY_MS = 24 * 60 * 60 * 1000;

test.describe('Signed-in routes inside the safe areas', () => {
  test.skip(!SERVICE_KEY, 'Needs a local Supabase with a service role key');

  const token = crypto.randomBytes(3).toString('hex');
  let admin: SupabaseClient;
  const userIds: string[] = [];
  let studioId = '';
  let listingId = '';
  let sessionId = '';
  let bookingId = '';
  let guestSession: unknown;
  let hostSession: unknown;
  let adminSession: unknown;
  const slug = `safe-area-pottery-${token}`;

  async function createUser(role: string) {
    const email = `e2e-safearea-${role}-${token}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Safe Area ${role}` },
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    userIds.push(data.user.id);
    await admin
      .from('profiles')
      .update({
        display_name: `Safe Area ${role}`,
        onboarding_completed: true,
        contact_phone_or_line: '089-555-0199',
      })
      .eq('id', data.user.id);
    const anon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, NODE_OPTIONS);
    const { data: signIn, error: signInError } =
      await anon.auth.signInWithPassword({ email, password });
    if (signInError || !signIn.session) throw new Error('sign in failed');
    return { id: data.user.id, session: signIn.session as unknown };
  }

  test.beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SERVICE_KEY, NODE_OPTIONS);
    const host = await createUser('host');
    const guest = await createUser('guest');
    hostSession = host.session;
    guestSession = guest.session;
    const platformAdmin = await createUser('admin');
    await admin
      .from('profiles')
      .update({ is_admin: true })
      .eq('id', platformAdmin.id);
    adminSession = platformAdmin.session;
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `Safe Area Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio)
      throw new Error(`studio: ${studioError?.message}`);
    studioId = studio.id as string;
    const { data: listing, error: listingError } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: `Safe Area Pottery ${token}`,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 950,
        status: 'published',
        promptpay_qr_url: 'http://127.0.0.1:1/promptpay-qr.png',
        promptpay_account_name: 'Safe Area Studio',
        promptpay_id: '0812345678',
        promptpay_target_type: 'phone',
        promptpay_target: '0812345678',
      })
      .select('id')
      .single();
    if (listingError || !listing)
      throw new Error(`listing: ${listingError?.message}`);
    listingId = listing.id as string;
    const startsAt = new Date(Date.now() + 3 * DAY_MS);
    const { data: session, error: sessionError } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(
          startsAt.getTime() + 2 * 60 * 60 * 1000,
        ).toISOString(),
        capacity: 8,
      })
      .select('id')
      .single();
    if (sessionError || !session)
      throw new Error(`session: ${sessionError?.message}`);
    sessionId = session.id as string;
    const { data: booking, error: bookingError } = await admin
      .from('bookings')
      .insert({
        listing_id: listingId,
        studio_id: studioId,
        session_id: sessionId,
        guest_user_id: guest.id,
        guest_name: 'Safe Area guest',
        guest_contact: '089-555-0199',
        status: 'confirmed',
        subtotal: 950,
        total: 950,
        unit_price_snapshot: 950,
        cancellation_policy_snapshot: 'free_24h',
        ticket_code: `GS-${token.toUpperCase()}`,
      })
      .select('id')
      .single();
    if (bookingError || !booking)
      throw new Error(`booking: ${bookingError?.message}`);
    bookingId = booking.id as string;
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

  const guestRoutes = () => [
    ['discover', '/discover'],
    ['listing', `/listings/${slug}`],
    ['book', `/listings/${slug}/book`],
    ['review', `/listings/${slug}/review?sessionId=${sessionId}&adults=1`],
    ['pay', `/listings/${slug}/pay?sessionId=${sessionId}&adults=1`],
    ['ticket', `/booking/${bookingId}/ticket`],
    ['bookings', '/bookings'],
    ['profile', '/profile'],
    ['onboarding-explore', '/onboarding/explore'],
  ];
  const hostRoutes = () => [
    ['host', '/host'],
    ['host-studio', '/host/studio'],
    ['host-verify', '/host/verify'],
    ['host-new', '/host/new'],
    ['host-edit', `/host/${slug}/edit`],
    ['host-guests', `/host/${slug}/guests`],
    ['onboarding-host', '/onboarding/host'],
  ];

  async function visit(
    page: Page,
    context: import('@playwright/test').BrowserContext,
    session: unknown,
    routes: string[][],
  ) {
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: INSETS });
    for (const [name, route] of routes) {
      await page.goto(route);
      await page.locator('#root h1, #root button').first().waitFor();
      await expectInsideInsets(page, `signed-in-${name}`);
    }
  }

  test('guest routes', async ({ page, context }) => {
    await visit(page, context, guestSession, guestRoutes());
  });

  test('host routes', async ({ page, context }) => {
    await visit(page, context, hostSession, hostRoutes());
  });

  test('admin route', async ({ page, context }) => {
    await visit(page, context, adminSession, [['admin', '/admin']]);
  });
});
