import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { test, expect } from './fixtures';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var ${name} for the E2E suite.`);
  }
  return value;
}

const SUPABASE_URL = requireEnv('VITE_SUPABASE_URL');
const SUPABASE_ANON_KEY = requireEnv('VITE_SUPABASE_ANON_KEY');
const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
const SUPABASE_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

const NODE_CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const GUEST_NAME = 'Nok Checkout';
const GUEST_CONTACT = '089-555-0142';
const GUEST_NOTE = 'Vegetarian, please';

test.describe('Checkout survives sign-in and Back (#389)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  let adminClient: SupabaseClient;
  let hostId = '';
  let guestId = '';
  let studioId = '';
  let listingId = '';
  let listingSlug = '';
  let sessionIds: string[] = [];
  let guestEmail = '';
  let guestPassword = '';
  let guestSession: unknown = null;

  async function createUser(role: 'host' | 'guest') {
    const email = `e2e-checkout-${role}-${token}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Checkout ${role}` },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create ${role}: ${error?.message}`);
    }
    // The saved contact is an email on purpose: the pre-fill must skip it
    const { error: profileError } = await adminClient
      .from('profiles')
      .update({
        display_name: `Checkout ${role}`,
        onboarding_completed: true,
        contact_phone_or_line: 'saved@example.com',
      })
      .eq('id', data.user.id);
    if (profileError) {
      throw new Error(`Failed to update ${role}: ${profileError.message}`);
    }
    return { id: data.user.id, email, password };
  }

  test.beforeAll(async () => {
    adminClient = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      NODE_CLIENT_OPTIONS,
    );
    const host = await createUser('host');
    const guest = await createUser('guest');
    hostId = host.id;
    guestId = guest.id;
    guestEmail = guest.email;
    guestPassword = guest.password;

    const anonClient = createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      NODE_CLIENT_OPTIONS,
    );
    const { data: signIn, error: signInError } =
      await anonClient.auth.signInWithPassword({
        email: guest.email,
        password: guest.password,
      });
    if (signInError || !signIn.session) {
      throw new Error(`Failed to sign in guest: ${signInError?.message}`);
    }
    guestSession = signIn.session;

    const { data: studio, error: studioError } = await adminClient
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Checkout Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio) {
      throw new Error(`Failed to seed studio: ${studioError?.message}`);
    }
    studioId = studio.id as string;

    listingSlug = `checkout-pottery-${token}`;
    const { data: listing, error: listingError } = await adminClient
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: `Checkout Pottery ${token}`,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 950,
        status: 'published',
        promptpay_qr_url: 'http://127.0.0.1:1/promptpay-qr.png',
        promptpay_account_name: 'Checkout Studio',
        promptpay_id: '0812345678',
        promptpay_target_type: 'phone',
        promptpay_target: '0812345678',
      })
      .select('id')
      .single();
    if (listingError || !listing) {
      throw new Error(`Failed to seed listing: ${listingError?.message}`);
    }
    listingId = listing.id as string;

    const sessions = [3, 4].map((days) => {
      const startsAt = new Date(Date.now() + days * DAY_MS);
      return {
        listing_id: listingId,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(
          startsAt.getTime() + 2 * 60 * 60 * 1000,
        ).toISOString(),
        capacity: 8,
      };
    });
    const { data: seeded, error: sessionError } = await adminClient
      .from('sessions')
      .insert(sessions)
      .select('id, starts_at')
      .order('starts_at');
    if (sessionError || !seeded) {
      throw new Error(`Failed to seed sessions: ${sessionError?.message}`);
    }
    sessionIds = seeded.map((row) => row.id as string);
  });

  test.afterAll(async () => {
    if (listingId) {
      await adminClient.from('bookings').delete().eq('listing_id', listingId);
      await adminClient.from('sessions').delete().eq('listing_id', listingId);
      await adminClient.from('listings').delete().eq('id', listingId);
    }
    if (studioId) {
      await adminClient.from('studios').delete().eq('id', studioId);
    }
    for (const id of [guestId, hostId]) {
      if (id) await adminClient.auth.admin.deleteUser(id);
    }
  });

  const slugPath = () => encodeURIComponent(listingSlug);

  // Review with the second Session, two Seats, and every detail typed in
  async function fillReview(page: Page) {
    await page.goto(
      `/listings/${slugPath()}/review?sessionId=${sessionIds[1]}&adults=1&youth=0`,
    );
    await page.getByRole('button', { name: 'Increase adults' }).click();
    await page.locator('#booking-guest-name').fill(GUEST_NAME);
    await page.locator('#booking-guest-contact').fill(GUEST_CONTACT);
    await page.locator('#booking-guest-note').fill(GUEST_NOTE);
  }

  async function expectReviewKept(page: Page) {
    await expect(page).toHaveURL(new RegExp(`/listings/${slugPath()}/review`));
    await expect(page).toHaveURL(new RegExp(`sessionId=${sessionIds[1]}`));
    await expect(page).not.toHaveURL(/handoff=/);
    await expect(page.locator('#booking-guest-name')).toHaveValue(GUEST_NAME);
    await expect(page.locator('#booking-guest-contact')).toHaveValue(
      GUEST_CONTACT,
    );
    await expect(page.locator('#booking-guest-note')).toHaveValue(GUEST_NOTE);
    await expect(page.getByText('2 / 8 max')).toBeVisible();
  }

  test('password sign-in from Review keeps Session, Seats, name, contact and note', async ({
    page,
  }) => {
    await fillReview(page);
    await page.getByRole('button', { name: 'SIGN IN TO BOOK' }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.locator('#login-email').fill(guestEmail);
    await page.locator('#login-password').fill(guestPassword);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();

    await expectReviewKept(page);
    await expect(
      page.getByRole('button', { name: 'PROCEED TO PAYMENT' }),
    ).toBeVisible();
  });

  test('Back from login without signing in keeps the details on Review (#629)', async ({
    page,
  }) => {
    await fillReview(page);
    await page.getByRole('button', { name: 'SIGN IN TO BOOK' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goBack();
    await expectReviewKept(page);

    await page.getByRole('button', { name: 'SIGN IN TO BOOK' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goBack();
    await expectReviewKept(page);
  });

  test('Back from login without signing in keeps the contact typed on Pay (#629)', async ({
    page,
  }) => {
    await page.goto(
      `/listings/${slugPath()}/pay?sessionId=${sessionIds[1]}&adults=2&youth=0`,
    );
    await page.locator('#pay-guest-contact').fill(GUEST_CONTACT);
    await page
      .getByRole('link', { name: 'SIGN IN TO SUBMIT TRANSFER SLIP' })
      .click();
    await expect(page).toHaveURL(/\/login/);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/listings/${slugPath()}/pay`));

    await page.getByRole('button', { name: 'Back to review' }).click();
    await expect(page.locator('#booking-guest-contact')).toHaveValue(
      GUEST_CONTACT,
    );
    await expect(page.getByText('2 / 8 max')).toBeVisible();
  });

  test('email-link sign-in from Review continues the Checkout in a new tab', async ({
    page,
    context,
    baseURL,
  }) => {
    await fillReview(page);
    await page.getByRole('button', { name: 'SIGN IN TO BOOK' }).click();
    await expect(page).toHaveURL(/\/login/);
    const redirect = new URL(page.url()).searchParams.get('redirect');
    expect(redirect).toContain('handoff=');

    // The email link signs the Guest in and opens the redirect path in a new tab
    const { data: link, error } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email: guestEmail,
    });
    if (error || !link.properties?.action_link) {
      throw new Error(`Failed to make a sign-in link: ${error?.message}`);
    }
    const verify = await fetch(link.properties.action_link, {
      redirect: 'manual',
    });
    const hash = new URL(verify.headers.get('location') ?? '').hash;
    expect(hash).toContain('access_token=');

    const newTab = await context.newPage();
    await newTab.goto(`${baseURL}${redirect}${hash}`);
    await expectReviewKept(newTab);
  });

  // Google sign-in needs a real Google account, so it is not run here. It uses the same redirect path
  // with the saved Checkout, which the two tests above cover.

  test('Back after signing in from Pay keeps name and note', async ({
    page,
    context,
  }) => {
    await context.addInitScript(
      ({ key, serialized }) => {
        if (window.name !== 'signed-out') {
          window.localStorage.setItem(key, serialized);
        }
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
    await page.goto(
      `/listings/${slugPath()}/review?sessionId=${sessionIds[1]}&adults=1&youth=0`,
    );
    await page.locator('#booking-guest-name').fill(GUEST_NAME);
    await page.locator('#booking-guest-contact').fill(GUEST_CONTACT);
    await page.locator('#booking-guest-note').fill(GUEST_NOTE);
    await page.getByRole('button', { name: 'PROCEED TO PAYMENT' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slugPath()}/pay`));

    // The session ends while the Guest is on Pay; the details stay with the history entry
    await page.evaluate((key) => {
      window.localStorage.removeItem(key);
      window.name = 'signed-out';
    }, SUPABASE_STORAGE_KEY);
    await page.reload();
    await page
      .getByRole('link', { name: 'SIGN IN TO SUBMIT TRANSFER SLIP' })
      .click();
    await expect(page).toHaveURL(/\/login/);

    await page.evaluate(() => {
      window.name = '';
    });
    await page.locator('#login-email').fill(guestEmail);
    await page.locator('#login-password').fill(guestPassword);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slugPath()}/pay`));
    await expect(page).not.toHaveURL(/handoff=/);

    await page.getByRole('button', { name: 'Back to review' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slugPath()}/review`));
    await expect(page.locator('#booking-guest-name')).toHaveValue(GUEST_NAME);
    await expect(page.locator('#booking-guest-contact')).toHaveValue(
      GUEST_CONTACT,
    );
    await expect(page.locator('#booking-guest-note')).toHaveValue(GUEST_NOTE);
  });

  test('after Sign out, no history entry gives the details, nor another tab (#830)', async ({
    page,
    context,
  }) => {
    await fillReview(page);
    await page.getByRole('button', { name: 'SIGN IN TO BOOK' }).click();
    await page.locator('#login-email').fill(guestEmail);
    await page.locator('#login-password').fill(guestPassword);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expectReviewKept(page);
    await page.getByRole('button', { name: 'PROCEED TO PAYMENT' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slugPath()}/pay`));
    const held = (tab = page) =>
      tab.evaluate(() =>
        JSON.stringify([
          window.history.state,
          { ...sessionStorage },
          { ...localStorage },
        ]),
      );
    expect(await held()).toContain(GUEST_NOTE);

    // The other tab ends on Discover, where no checkout page reads the details: only the app-wide listener removes them
    const other = await context.newPage();
    await other.goto(page.url().replace('/pay', '/review'));
    await other.locator('#booking-guest-contact').fill(GUEST_CONTACT);
    await other.locator('#booking-guest-note').fill(GUEST_NOTE);
    await other.getByRole('button', { name: 'PROCEED TO PAYMENT' }).click();
    await expect(other).toHaveURL(/\/pay/);
    await other.goto('/discover');
    expect(await held(other)).toContain(GUEST_NOTE);

    await page.goto('/profile');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/discover/);
    await expect.poll(() => held(other)).not.toContain(GUEST_NOTE);
    for (const step of ['pay', 'review']) {
      await page.goBack();
      if (step === 'pay' && !page.url().includes('/pay')) await page.goBack();
      await expect(page).toHaveURL(
        new RegExp(`/listings/${slugPath()}/${step}`),
      );
      const text = await held();
      for (const detail of [GUEST_NAME, GUEST_CONTACT, GUEST_NOTE]) {
        expect(text).not.toContain(detail);
      }
    }
    await expect(page.locator('#booking-guest-note')).toHaveValue('');
  });

  test('Review, back to the date step, then Review keeps the details (#690)', async ({
    page,
    context,
  }) => {
    await context.addInitScript(
      ({ key, serialized }) => {
        window.localStorage.setItem(key, serialized);
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
    await fillReview(page);

    for (const leaveReview of [
      page.getByRole('button', { name: 'Back to date selection' }),
      page.getByRole('link', { name: 'Edit', exact: true }),
    ]) {
      await leaveReview.click();
      await expect(page).toHaveURL(new RegExp(`/listings/${slugPath()}/book`));
      await page.getByRole('button', { name: /continue/i }).click();
      await expectReviewKept(page);
    }
  });

  test('the contact pre-fill skips an email saved on the profile', async ({
    page,
    context,
  }) => {
    await context.addInitScript(
      ({ key, serialized }) => {
        window.localStorage.setItem(key, serialized);
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
    const query = `sessionId=${sessionIds[0]}&adults=1&youth=0`;
    // Wait for the account read: before it lands the form has only placeholders
    const profileRead = page.waitForResponse(/\/rest\/v1\/profiles/);
    await page.goto(`/listings/${slugPath()}/review?${query}`);
    await profileRead;
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#booking-guest-contact')).toHaveValue('');

    const payProfileRead = page.waitForResponse(/\/rest\/v1\/profiles/);
    await page.goto(`/listings/${slugPath()}/pay?${query}`);
    await payProfileRead;
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#pay-guest-contact')).toHaveValue('');
  });
});
