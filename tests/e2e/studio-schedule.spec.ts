import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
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
const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

const DAY_MS = 24 * 60 * 60 * 1000;

test.describe('Studio Schedule (#806)', () => {
  const token = crypto.randomBytes(3).toString('hex');
  const email = `e2e-schedule-guest-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const title = `Schedule Pottery ${token}`;
  const draftTitle = `Schedule Draft ${token}`;
  const listingSlug = `schedule-pottery-${token}`;
  const hostEmail = `e2e-schedule-host-${token}@goooodstuff.test`;
  const userIds: string[] = [];
  const listingIds: string[] = [];
  let admin: SupabaseClient;
  let studioId = '';
  let studioSlug = '';
  let pickedSessionId = '';

  async function createUser(userEmail: string, userPassword: string) {
    const { data, error } = await admin.auth.admin.createUser({
      email: userEmail,
      password: userPassword,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(error?.message);
    userIds.push(data.user.id);
    const { error: profileError } = await admin
      .from('profiles')
      .update({ display_name: 'Schedule', onboarding_completed: true })
      .eq('id', data.user.id);
    if (profileError) throw new Error(profileError.message);
    return data.user.id;
  }

  async function createListing(slug: string, name: string, status: string) {
    const { data, error } = await admin
      .from('listings')
      .insert({
        studio_id: studioId,
        slug,
        title: name,
        tagline: 'Wheel throwing for beginners.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4',
        price: 950,
        status,
        promptpay_qr_url: 'http://127.0.0.1:1/promptpay-qr.png',
        promptpay_account_name: 'Schedule Studio',
        promptpay_id: '0812345678',
        promptpay_target_type: 'phone',
        promptpay_target: '0812345678',
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(error?.message);
    listingIds.push(data.id as string);
    return data.id as string;
  }

  async function createSession(
    listingId: string,
    days: number,
    seats: { capacity: number; booked_seats: number },
  ) {
    const startsAt = new Date(Date.now() + days * DAY_MS);
    const { data, error } = await admin
      .from('sessions')
      .insert({
        listing_id: listingId,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + DAY_MS / 12).toISOString(),
        ...seats,
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(error?.message);
    return data.id as string;
  }

  test.beforeAll(async () => {
    admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await createUser(email, password);
    const hostId = await createUser(hostEmail, password);
    const { data: studio, error } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Schedule Studio ${token}`,
        bio: 'Pottery studio in Ari, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id, slug')
      .single();
    if (error || !studio) throw new Error(error?.message);
    studioId = studio.id as string;
    studioSlug = studio.slug as string;

    const published = await createListing(listingSlug, title, 'published');
    await createSession(published, 2, { capacity: 4, booked_seats: 4 });
    await createSession(published, 3, { capacity: 8, booked_seats: 0 });
    pickedSessionId = await createSession(published, 4, {
      capacity: 8,
      booked_seats: 6,
    });
    const cancelled = await createSession(published, 5, {
      capacity: 8,
      booked_seats: 0,
    });
    const { error: cancelError } = await admin
      .from('sessions')
      .update({ status: 'cancelled' })
      .eq('id', cancelled);
    if (cancelError) throw new Error(cancelError.message);
    await createSession(published, 45, { capacity: 8, booked_seats: 0 });
    const draft = await createListing(
      `schedule-draft-${token}`,
      draftTitle,
      'paused',
    );
    await createSession(draft, 3, { capacity: 8, booked_seats: 0 });
  });

  test.afterAll(async () => {
    for (const id of listingIds) {
      await admin.from('sessions').delete().eq('listing_id', id);
      await admin.from('listings').delete().eq('id', id);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  test('schedule, date step with the Session chosen, and Back', async ({
    page,
  }) => {
    const schedule = new RegExp(`/studios/${studioSlug}$`);
    const rows = page.getByRole('link', { name: new RegExp(title) });

    await page.goto(`/studios/${studioSlug}`);
    await expect(rows).toHaveCount(2);
    await expect(page.getByText('Sold out')).toBeVisible();
    await expect(page.getByText(draftTitle)).toHaveCount(0);
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(rows).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(
      0,
    );

    await rows.filter({ hasText: '2 seats left' }).click();
    await expect(page).toHaveURL(
      new RegExp(
        `/listings/${listingSlug}/book\\?sessionId=${pickedSessionId}`,
      ),
    );
    await expect(
      page.getByRole('button', { name: /2 seats left/, pressed: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back to the schedule' }).click();
    await expect(page).toHaveURL(schedule);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
  });

  test('Back returns to the schedule after sign-in, Review and Pay', async ({
    page,
  }) => {
    await page.goto(`/studios/${studioSlug}`);
    await page
      .getByRole('link', { name: new RegExp(title) })
      .first()
      .click();
    await page.getByRole('button', { name: 'SIGN IN TO CONTINUE' }).click();
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`/listings/${listingSlug}/book`));
    await page.getByRole('button', { name: 'CONTINUE' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${listingSlug}/review`));
    await page.locator('#booking-guest-contact').fill('089-555-0199');
    await page.getByRole('button', { name: 'PROCEED TO PAYMENT' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${listingSlug}/pay`));
    await page.getByRole('button', { name: 'Back to review' }).click();
    await page.getByRole('button', { name: 'Back to date selection' }).click();
    await page.getByRole('button', { name: 'Back to the schedule' }).click();
    await expect(page).toHaveURL(new RegExp(`/studios/${studioSlug}$`));
  });

  test('the owner sees no more than a Visitor', async ({ page }) => {
    await page.goto('/login');
    await page.locator('#login-email').fill(hostEmail);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);

    await page.goto(`/studios/${studioSlug}`);
    await expect(
      page.getByRole('link', { name: new RegExp(title) }),
    ).toHaveCount(2);
    await expect(page.getByText(draftTitle)).toHaveCount(0);
  });

  test('a date step opened from a direct link goes back to the Listing', async ({
    page,
  }) => {
    await page.goto(`/listings/${listingSlug}/book`);
    await page.getByRole('button', { name: 'Back to listing details' }).click();
    await expect(page).toHaveURL(new RegExp(`/listings/${listingSlug}$`));
  });

  test('See all sessions on the Listing page, and Back to where the visit began', async ({
    page,
  }) => {
    const listing = new RegExp(`/listings/${listingSlug}$`);
    const schedule = new RegExp(`/studios/${studioSlug}$`);
    const back = page.getByRole('button', { name: 'Back', exact: true });

    // The Worker can serve the Discover list of an earlier spec once more, so load it until this Listing is there
    const card = page.getByRole('link', { name: new RegExp(title) });
    await expect(async () => {
      await page.goto('/discover');
      await expect(card).toBeVisible({ timeout: 3000 });
    }).toPass();
    await card.click();
    await page.getByRole('link', { name: 'See all sessions' }).click();
    await expect(page).toHaveURL(schedule);
    await page
      .getByRole('link', { name: new RegExp(title) })
      .first()
      .click();
    await page.getByRole('button', { name: 'Back to the schedule' }).click();
    await back.click();
    await expect(page).toHaveURL(listing);
    await page.getByRole('button', { name: 'Go back' }).click();
    await expect(page).toHaveURL(/\/discover$/);
  });

  test('the Host copies the schedule as text (#847)', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/login');
    await page.locator('#login-email').fill(hostEmail);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto('/host/studio');

    await page
      .getByRole('button', { name: 'Share the Studio Schedule' })
      .click();
    const sheet = page.getByRole('dialog', { name: 'Share your schedule' });
    await expect(
      sheet.getByRole('button', { name: /^Share link/ }),
    ).toBeVisible();
    await sheet.getByRole('button', { name: /^Copy as text/ }).click();

    const text = page.getByRole('region', { name: 'Text preview' });
    await expect(text).toContainText(title);
    // Bangkok dates, far enough to include the Session 45 days ahead
    await page
      .getByLabel('To', { exact: true })
      .fill(
        new Date(Date.now() + 46 * DAY_MS + DAY_MS * (7 / 24))
          .toISOString()
          .slice(0, 10),
      );
    await expect(text.getByText(title)).toContainText('(Full)');
    await page.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(page.getByText('Text copied')).toBeVisible();

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.split(title)).toHaveLength(5);
    expect(copied).not.toContain(draftTitle);
    expect(copied).toContain(`/studios/${studioSlug}`);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Share the Studio Schedule' }),
    ).toBeFocused();
  });

  test('the Host shares and downloads schedule images (#848)', async ({
    page,
  }) => {
    const violations: string[] = [];
    page.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) {
        violations.push(message.text());
      }
    });
    // A device that shares files, until the test says it cannot
    await page.addInitScript(() => {
      const shared: { names: string[]; tapped: boolean }[] = [];
      Object.assign(window, { shared, canShareFiles: true });
      Object.defineProperties(navigator, {
        canShare: {
          value: () =>
            (window as unknown as { canShareFiles: boolean }).canShareFiles,
        },
        share: {
          value: async ({ files }: { files: File[] }) => {
            shared.push({
              names: files.map((file) => `${file.name} ${file.type}`),
              tapped: navigator.userActivation?.isActive ?? true,
            });
          },
        },
      });
    });
    await page.goto('/login');
    await page.locator('#login-email').fill(hostEmail);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.goto('/host/studio');
    await page
      .getByRole('button', { name: 'Share the Studio Schedule' })
      .click();
    await page.getByRole('button', { name: /^Make an image/ }).click();

    const sheet = page.getByRole('dialog', { name: 'Schedule image' });
    await sheet
      .getByLabel('To', { exact: true })
      .fill(
        new Date(Date.now() + 46 * DAY_MS + DAY_MS * (7 / 24))
          .toISOString()
          .slice(0, 10),
      );
    const images = sheet.getByRole('img');
    await expect(images.first()).toHaveAttribute('alt', new RegExp(title));
    await expect
      .poll(() =>
        images
          .first()
          .evaluate((img: HTMLImageElement) => [
            img.naturalWidth,
            img.naturalHeight,
          ]),
      )
      .toEqual([1080, 1920]);

    await sheet.getByRole('button', { name: 'Share image' }).click();
    const shared = await page.evaluate(
      () =>
        (
          window as unknown as {
            shared: { names: string[]; tapped: boolean }[];
          }
        ).shared,
    );
    expect(shared).toEqual([
      {
        names: [`${studioSlug}-schedule-list-1.png image/png`],
        tapped: true,
      },
    ]);

    await sheet.getByRole('button', { name: 'Calendar' }).click();
    // The range covers at least two months
    await expect(images.nth(1)).toBeVisible();
    await page.evaluate(() => {
      Object.assign(window, { canShareFiles: false });
    });
    const download = page.waitForEvent('download');
    await sheet.getByRole('button', { name: 'Share image' }).click();
    expect((await download).suggestedFilename()).toBe(
      `${studioSlug}-schedule-calendar-1.png`,
    );
    await expect(sheet.getByText('Downloaded to this device.')).toBeVisible();
    expect(violations).toEqual([]);
  });

  test('the Host puts a workshop photo in the schedule image (#863)', async ({
    page,
  }) => {
    const files = ['pottery-1.webp', 'pottery-3.webp'];
    const paths = files.map((file) => `${studioId}/e2e-${token}-${file}`);
    const bucket = admin.storage.from('listing-covers');
    for (const [i, file] of files.entries()) {
      const { error } = await bucket.upload(
        paths[i],
        readFileSync(path.resolve('public/images/activities', file)),
        { contentType: 'image/webp' },
      );
      if (error) throw new Error(error.message);
    }
    const urls = paths.map((p) => bucket.getPublicUrl(p).data.publicUrl);
    const { error } = await admin
      .from('listings')
      .update({
        images: [
          { url: '/images/activities/pottery-2.webp', alt: 'Preset' },
          { url: urls[0], alt: 'Hands at the wheel' },
          { url: urls[1], alt: 'Clay tools' },
        ],
      })
      .eq('id', listingIds[0]);
    if (error) throw new Error(error.message);

    try {
      await page.goto('/login');
      await page.locator('#login-email').fill(hostEmail);
      await page.locator('#login-password').fill(password);
      await page.getByRole('button', { name: 'Log in', exact: true }).click();
      await expect(page).not.toHaveURL(/\/login/);
      await page.goto('/host/studio');
      await page
        .getByRole('button', { name: 'Share the Studio Schedule' })
        .click();
      await page.getByRole('button', { name: /^Make an image/ }).click();

      const sheet = page.getByRole('dialog', { name: 'Schedule image' });
      const photos = sheet.getByRole('group', {
        name: 'Add a workshop photo?',
      });
      const image = sheet.getByRole('img').first();
      // The average color of the top of the image, which only a photo can change
      const top = () =>
        image.evaluate(async (img: HTMLImageElement) => {
          await img.decode();
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 1;
          const ctx = canvas.getContext('2d')!;
          ctx.drawImage(img, 0, 40, 1080, 200, 0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join();
        });

      await expect(photos.getByRole('button', { name: /^Photo/ })).toHaveCount(
        2,
      );
      await expect(
        photos.getByRole('button', { name: 'Photo 1: Hands at the wheel' }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(image).toBeVisible();
      const first = await top();
      expect(first).not.toBe('255,255,255');
      await photos.getByRole('button', { name: 'Photo 2: Clay tools' }).click();
      await expect(image).toBeVisible();
      expect(await top()).not.toBe(first);
      await photos.getByRole('button', { name: 'No photo' }).click();
      await expect(image).toBeVisible();
      expect(await top()).toBe('255,255,255');

      const requests: string[] = [];
      page.on('request', (request) => {
        if (/^https?:/.test(request.url())) requests.push(request.url());
      });
      await photos
        .getByLabel('Upload', { exact: true })
        .setInputFiles(path.resolve('public/images/activities/cooking-2.webp'));
      await expect(
        photos.getByRole('button', { name: 'Your uploaded photo' }),
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(image).toBeVisible();
      expect(await top()).not.toBe('255,255,255');
      expect(requests).toEqual([]);

      await photos.getByLabel('Upload', { exact: true }).setInputFiles({
        name: 'broken.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from('not an image'),
      });
      await expect(sheet.getByRole('alert')).toContainText(
        'Could not load this photo.',
      );
      await expect(
        sheet.getByRole('button', { name: 'Share image' }),
      ).toBeDisabled();
      await photos.getByRole('button', { name: /^Photo 1/ }).click();
      await expect(image).toBeVisible();
      expect(await top()).toBe(first);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    } finally {
      await admin
        .from('listings')
        .update({ images: [] })
        .eq('id', listingIds[0]);
      await bucket.remove(paths);
    }
  });

  test('the Host customizes the schedule image and saves the style (#864)', async ({
    page,
  }) => {
    const storyFonts: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.includes('/fonts/story/')) storyFonts.push(pathname);
    });
    await page.goto('/login');
    await page.locator('#login-email').fill(hostEmail);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).not.toHaveURL(/\/login/);
    const sheet = page.getByRole('dialog');
    const image = sheet.getByRole('img').first();
    const openImage = async () => {
      await page.goto('/host/studio');
      await page
        .getByRole('button', { name: 'Share the Studio Schedule' })
        .click();
      await page.getByRole('button', { name: /^Make an image/ }).click();
      await expect(image).toBeVisible();
    };
    // The color of the bottom left corner, where nothing is drawn
    const corner = () =>
      image.evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 1900, 1, 1, 0, 0, 1, 1);
        return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join();
      });

    await openImage();
    expect(await corner()).toBe('255,255,255');
    expect(storyFonts).toEqual([]);

    await sheet.getByRole('button', { name: 'Customize' }).click();
    await sheet.getByRole('button', { name: 'Clay' }).click();
    await expect.poll(corner).toBe('243,233,220');
    await sheet.getByRole('button', { name: 'Text', exact: true }).click();
    await sheet.getByLabel('Title', { exact: true }).fill('ปั้นดินกับเรา');
    await expect(image).toHaveAttribute('alt', /^ปั้นดินกับเรา\./);
    await sheet.getByRole('button', { name: 'Schedule', exact: true }).click();
    await sheet.getByRole('switch', { name: 'Prices' }).click();
    await expect(image).toHaveAttribute('alt', /฿950/);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);

    await page.keyboard.press('Escape');
    await sheet.getByRole('button', { name: 'Keep editing' }).click();
    await sheet.getByRole('button', { name: 'Save my style' }).click();
    await expect(
      sheet.getByRole('button', { name: 'Share image' }),
    ).toBeEnabled();

    // The style is there after a reload, and the title of this month is not
    await openImage();
    expect(await corner()).toBe('243,233,220');
    await expect(image).toHaveAttribute('alt', /฿950/);
    await expect(image).not.toHaveAttribute('alt', /ปั้นดินกับเรา/);
  });
});
