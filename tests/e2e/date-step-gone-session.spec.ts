import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';

// More upcoming Sessions than one read returns
const UPCOMING = 1005;
const HOUR_MS = 60 * 60 * 1000;

test.describe('Date step links (#817)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const email = (role: string) => `e2e-gone-${role}-${token}@goooodstuff.test`;
  const slug = `gone-pottery-${token}`;
  const userIds: string[] = [];
  let admin: SupabaseClient;
  let listingId = '';
  let studioId = '';
  let lastSessionId = '';
  let cancelledSessionId = '';

  async function createUser(role: string) {
    const { data, error } = await admin.auth.admin.createUser({
      email: email(role),
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(error?.message);
    userIds.push(data.user.id);
    await admin
      .from('profiles')
      .update({ display_name: 'Nok Guest', onboarding_completed: true })
      .eq('id', data.user.id);
    return data.user.id;
  }

  async function createSessions(offsetHours: number[], status = 'open') {
    const { data, error } = await admin
      .from('sessions')
      .insert(
        offsetHours.map((offset) => ({
          listing_id: listingId,
          starts_at: new Date(Date.now() + offset * HOUR_MS).toISOString(),
          ends_at: new Date(Date.now() + (offset + 1) * HOUR_MS).toISOString(),
          capacity: 8,
          status,
        })),
      )
      .select('id, starts_at');
    if (error || !data) throw new Error(error?.message);
    return data
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
      .map((row) => row.id as string);
  }

  test.beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await createUser('guest');
    const studio = await admin
      .from('studios')
      .insert({
        owner_id: await createUser('host'),
        name: `Gone Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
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
        title: `Gone Pottery ${token}`,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 0,
        status: 'published',
      })
      .select('id')
      .single();
    if (listing.error) throw new Error(listing.error.message);
    listingId = listing.data.id;
    const ids = await createSessions(
      Array.from({ length: UPCOMING }, (_, i) => 48 + i * 24),
    );
    lastSessionId = ids[ids.length - 1];
    [cancelledSessionId] = await createSessions([72], 'cancelled');
  });

  test.afterAll(async () => {
    await admin.from('sessions').delete().eq('listing_id', listingId);
    await admin.from('listings').delete().eq('id', listingId);
    await admin.from('studios').delete().eq('id', studioId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  test('a cancelled Session is not replaced, and the Guest picks one', async ({
    page,
  }) => {
    await page.goto(`/listings/${slug}/book?sessionId=${cancelledSessionId}`);
    const message = page.getByText('That session is no longer available.');
    const pressed = page.getByRole('button', {
      name: /seats left/,
      pressed: true,
    });
    await expect(message).toBeVisible();
    await expect(pressed).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'CONTINUE' })).toBeDisabled();

    await page
      .getByRole('button', { name: /available session/ })
      .first()
      .click();
    await expect(pressed).toHaveCount(0);
    await page.getByRole('button', { name: /seats left/ }).click();
    await expect(message).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'SIGN IN TO CONTINUE' }),
    ).toBeEnabled();
  });

  test('a Session past the row limit is chosen, and Review keeps it', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(email('guest'));
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);

    await page.goto(`/listings/${slug}/book?sessionId=${lastSessionId}`);
    const pressed = page.getByRole('button', {
      name: /seats left/,
      pressed: true,
    });
    await expect(pressed).toHaveCount(1);
    const chosenDay = await page
      .getByRole('button', { name: /available session/, pressed: true })
      .getAttribute('aria-label');
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await expect(page).toHaveURL(new RegExp(`sessionId=${lastSessionId}`));
    await page.getByRole('button', { name: 'Back to date selection' }).click();
    await expect(pressed).toHaveCount(1);
    await expect(
      page.getByRole('button', { name: /available session/, pressed: true }),
    ).toHaveAttribute('aria-label', chosenDay!);
    await expect(
      page.getByText('That session is no longer available.'),
    ).toHaveCount(0);
  });
});
