import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { test, expect } from './fixtures';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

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

test.describe('Back navigation through the booking flow (AGENTS.md rule 5)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  const listingTitle = `Back Nav Pottery ${token}`;
  const guestContact = '089-555-0199';
  let adminClient: SupabaseClient;
  let hostId = '';
  let guestId = '';
  let studioId = '';
  let listingId = '';
  let listingSlug = '';
  let guestSession: unknown = null;

  async function createUser(role: 'host' | 'guest') {
    const email = `e2e-backnav-${role}-${token}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: `Back Nav ${role}` },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create ${role}: ${error?.message}`);
    }
    const { error: profileError } = await adminClient
      .from('profiles')
      .update({
        display_name: `Back Nav ${role}`,
        onboarding_completed: true,
        contact_phone_or_line: guestContact,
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
        name: `Back Nav Studio ${token}`,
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

    listingSlug = `back-nav-pottery-${token}`;
    const { data: listing, error: listingError } = await adminClient
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: listingTitle,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 950,
        status: 'published',
        promptpay_qr_url: 'http://127.0.0.1:1/promptpay-qr.png',
        promptpay_account_name: 'Back Nav Studio',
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
    const { error: sessionError } = await adminClient
      .from('sessions')
      .insert(sessions);
    if (sessionError) {
      throw new Error(`Failed to seed sessions: ${sessionError.message}`);
    }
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

  test('a signed-in guest who opens the root lands on Discover', async ({
    page,
    context,
  }) => {
    await context.addInitScript(
      ({ key, serialized }) => {
        window.localStorage.setItem(key, serialized);
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
    await page.goto('/');
    await expect(page).toHaveURL(/\/discover$/);

    await page.goBack();
    await expect(page).not.toHaveURL(/\/discover$/);
    await expect(
      page.getByRole('link', { name: 'GET THE GOOOODSTUFF' }),
    ).toHaveCount(0);
  });

  for (const { name, delayMs, blocked, expired } of [
    {
      name: 'while the session check is slow',
      delayMs: 1_500,
      blocked: false,
      expired: false,
    },
    {
      name: 'when the token refresh stalls',
      delayMs: 0,
      blocked: true,
      expired: true,
    },
    {
      name: 'when the server check of a valid token stalls',
      delayMs: 0,
      blocked: true,
      expired: false,
    },
  ]) {
    test(`a signed-in guest sees a loading screen at the root, never Welcome, ${name}`, async ({
      page,
      context,
    }) => {
      // An expired token makes auth-js refresh it first, so a stalled refresh leaves only the saved session
      const session = expired
        ? { ...(guestSession as object), expires_at: 1, expires_in: 0 }
        : guestSession;
      await context.addInitScript(
        ({ key, serialized }) => {
          window.localStorage.setItem(key, serialized);
          const seen = window as unknown as { sawWelcome: boolean };
          seen.sawWelcome = false;
          new MutationObserver(() => {
            if (document.body?.textContent?.includes('GET THE GOOOODSTUFF')) {
              seen.sawWelcome = true;
            }
          }).observe(document, { childList: true, subtree: true });
        },
        { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(session) },
      );
      await page.route('**/auth/v1/**', async (route) => {
        if (blocked) return;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        await route.continue();
      });

      await page.goto('/');
      await expect(page.getByText('Just a moment…')).toBeVisible();
      await expect(page).toHaveURL(/\/discover$/);
      expect(
        await page.evaluate(
          () => (window as unknown as { sawWelcome: boolean }).sawWelcome,
        ),
      ).toBe(false);
    });
  }

  test('a signed-out visitor who opens the root stays on Welcome', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(
      page.getByRole('link', { name: 'GET THE GOOOODSTUFF' }),
    ).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveURL(/\/$/);
  });

  test('back from each step returns to the previous step, then to Discover', async ({
    page,
    context,
  }) => {
    await context.addInitScript(
      ({ key, serialized }) => {
        window.localStorage.setItem(key, serialized);
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(guestSession) },
    );
    const slug = encodeURIComponent(listingSlug);

    const card = page.getByRole('link', { name: new RegExp(listingTitle) });
    // The Worker caches the Discover rows for 60 s, so a new listing can take a while to show.
    await expect(async () => {
      await page.goto('/discover');
      await expect(card).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 80_000, intervals: [2_000, 5_000] });
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}$`));

    await page.getByRole('link', { name: 'BOOK NOW' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/book`));

    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/review`));

    const guestNote = 'Vegetarian, please';
    await page.locator('#booking-guest-contact').fill(guestContact);
    await page.locator('#booking-guest-note').fill(guestNote);
    await page.getByRole('button', { name: 'PROCEED TO PAYMENT' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/pay`));
    // Personal details travel in history state, never in the URL
    await expect(page).not.toHaveURL(/guestContact|guestName|guestNote/);

    await page.getByRole('button', { name: 'Back to review' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/review`));
    await expect(page.locator('#booking-guest-contact')).toHaveValue(
      guestContact,
    );
    await expect(page.locator('#booking-guest-note')).toHaveValue(guestNote);

    await page.getByRole('button', { name: 'Back to date selection' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}/book`));

    await page.getByRole('button', { name: 'Back to listing details' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${slug}$`));

    await page.getByRole('button', { name: 'Go back' }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByText(listingTitle).first()).toBeVisible();
  });
});
