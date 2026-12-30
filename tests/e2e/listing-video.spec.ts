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
const TIKTOK_ID = '7312345678901234567';
const EMBED_HOSTS = /^https:\/\/www\.(tiktok|instagram)\.com\//;

test.describe('Listing Video (#550)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  const listingSlug = `video-pottery-${token}`;
  let adminClient: SupabaseClient;
  let hostId = '';
  let studioId = '';
  let listingId = '';
  let hostSession: unknown = null;

  test.beforeAll(async () => {
    adminClient = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      NODE_CLIENT_OPTIONS,
    );
    const email = `e2e-video-host-${token}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data: created, error: userError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { display_name: 'Video Host' },
      });
    if (userError || !created.user) {
      throw new Error(`Failed to create host: ${userError?.message}`);
    }
    hostId = created.user.id;
    await adminClient
      .from('profiles')
      .update({ display_name: 'Video Host', onboarding_completed: true })
      .eq('id', hostId);

    const anonClient = createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      NODE_CLIENT_OPTIONS,
    );
    const { data: signIn, error: signInError } =
      await anonClient.auth.signInWithPassword({ email, password });
    if (signInError || !signIn.session) {
      throw new Error(`Failed to sign in host: ${signInError?.message}`);
    }
    hostSession = signIn.session;

    const { data: studio, error: studioError } = await adminClient
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Video Studio ${token}`,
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

    const { data: listing, error: listingError } = await adminClient
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: `Video Pottery ${token}`,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        google_maps_url: 'https://maps.google.com/?q=Ari',
        images: [
          { url: '/images/preview-default.png', alt: 'Pottery 1' },
          { url: '/images/preview-default.png', alt: 'Pottery 2' },
          { url: '/images/preview-default.png', alt: 'Pottery 3' },
        ],
        about: { intro: 'Wheel throwing for beginners.' },
        price: 0,
        status: 'published',
        video: { platform: 'tiktok', id: TIKTOK_ID },
      })
      .select('id')
      .single();
    if (listingError || !listing) {
      throw new Error(`Failed to seed listing: ${listingError?.message}`);
    }
    listingId = listing.id as string;

    const startsAt = new Date(Date.now() + 3 * DAY_MS);
    const { error: sessionError } = await adminClient.from('sessions').insert({
      listing_id: listingId,
      starts_at: startsAt.toISOString(),
      ends_at: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000).toISOString(),
      capacity: 8,
    });
    if (sessionError) {
      throw new Error(`Failed to seed session: ${sessionError.message}`);
    }
  });

  test.afterAll(async () => {
    if (listingId) {
      await adminClient.from('sessions').delete().eq('listing_id', listingId);
      await adminClient.from('listings').delete().eq('id', listingId);
    }
    if (studioId) await adminClient.from('studios').delete().eq('id', studioId);
    if (hostId) await adminClient.auth.admin.deleteUser(hostId);
  });

  test('a Guest loads the TikTok player only after tapping play', async ({
    page,
  }) => {
    const embedRequests: string[] = [];
    // No real TikTok in tests: a stub page stands in for the player
    await page.route(EMBED_HOSTS, (route) => {
      embedRequests.push(route.request().url());
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>player</title>',
      });
    });

    await page.goto(`/listings/${listingSlug}`);
    const play = page.getByRole('button', { name: 'Watch on TikTok' });
    await expect(play).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(embedRequests).toEqual([]);

    const hasHorizontalScroll = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalScroll).toBe(false);

    await play.click();
    const player = page.locator('iframe[title="TikTok post"]');
    await expect(player).toHaveAttribute(
      'src',
      `https://www.tiktok.com/player/v1/${TIKTOK_ID}?autoplay=1&rel=0`,
    );
    await expect.poll(() => embedRequests.length).toBeGreaterThan(0);
    const box = await player.boundingBox();
    expect(box!.height).toBeGreaterThan(box!.width);

    await page.getByRole('button', { name: 'Close post' }).click();
    await expect(player).toHaveCount(0);
    await expect(play).toBeVisible();
  });

  test('a Host swaps the video for an Instagram Reel in the Listing form', async ({
    page,
    context,
  }) => {
    await context.addInitScript(
      ({ key, serialized }) => {
        window.localStorage.setItem(key, serialized);
      },
      { key: SUPABASE_STORAGE_KEY, serialized: JSON.stringify(hostSession) },
    );
    await page.goto(`/host/${listingSlug}/edit?step=photos`);

    const link = page.getByLabel(/video link/i);
    await expect(link).toHaveValue(`https://www.tiktok.com/video/${TIKTOK_ID}`);

    await link.fill('https://www.instagram.com/p/C9xYz12AbCd/');
    await expect(
      page.getByText(
        'Paste a TikTok video, TikTok photo post or Instagram Reel link.',
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Remove video' }),
    ).toHaveCount(0);

    await link.fill(`https://www.tiktok.com/@ari.ceramics/photo/${TIKTOK_ID}`);
    await expect(page.getByText('TikTok post found')).toBeVisible();

    await link.fill('https://www.instagram.com/reel/C9xYz12AbCd/?igsh=abc');
    await expect(page.getByText('Instagram Reel found')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Watch on Instagram/ }),
    ).toBeVisible();

    // Advance from photos (06) through payment (13) to preview (14) to save
    const nextBtn = page.getByRole('button', { name: 'Continue', exact: true });
    for (let i = 0; i < 7; i += 1) {
      await nextBtn.click();
    }
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page
      .getByRole('button', { name: 'Save changes', exact: true })
      .click();
    await expect(page).toHaveURL(/\/host$/);

    const { data } = await adminClient
      .from('listings')
      .select('video')
      .eq('id', listingId)
      .single();
    expect(data!.video).toEqual({ platform: 'instagram', id: 'C9xYz12AbCd' });
  });
});
