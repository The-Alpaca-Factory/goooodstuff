import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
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

type Break = (page: Page) => Promise<unknown>;

const step = (page: Page, n: number) =>
  page.getByRole('button', { name: new RegExp(`^${n}\\. `) }).click();

// One entry for each error section: how to cause only that error in a valid Listing
const CASES: [name: string, breakIt: Break][] = [
  [
    'photos',
    (page) => page.getByRole('button', { name: 'Remove photo 1' }).click(),
  ],
  [
    'video',
    (page) => page.getByLabel(/video link/i).fill('https://example.com/x'),
  ],
  ['title', (page) => page.locator('#host-workshop-title').fill('')],
  [
    'categories',
    (page) =>
      page.getByRole('button', { name: 'Craft', exact: true }).first().click(),
  ],
  ['description', (page) => page.locator('#host-description').fill('')],
  [
    'youth-age',
    async (page) => {
      await page.getByRole('switch', { name: 'Kids workshop' }).click();
      await page.locator('#host-youth-min-age').fill('99');
    },
  ],
  [
    'location',
    (page) => page.getByLabel(/google maps/i).fill('http://nope.example'),
  ],
  [
    'schedule-duration',
    async (page) => {
      await step(page, 2);
      await page.locator('#host-custom-duration').fill('99');
    },
  ],
  [
    'schedule-sessions',
    async (page) => {
      await step(page, 2);
      await page
        .getByRole('button', { name: /^Clear all sessions on/ })
        .click();
    },
  ],
  [
    'schedule-sessions-after-add',
    async (page) => {
      await step(page, 2);
      await page
        .getByRole('button', { name: /^Clear all sessions on/ })
        .click();
      // The second tap leaves an older message above the Session error
      const add = page.getByRole('button', { name: 'Add', exact: true });
      await add.first().click();
      await add.first().click();
      await expect(page.getByText('is already selected')).toBeVisible();
      // A short view cannot show both messages at once
      await page.setViewportSize({ width: 390, height: 480 });
    },
  ],
  // Nothing to break: this Listing was saved with a group size over the limit
  ['schedule-group-size', (page) => step(page, 2)],
  [
    'price',
    async (page) => {
      await step(page, 2);
      await page.locator('#host-price').fill('');
    },
  ],
  [
    'package-list',
    async (page) => {
      await step(page, 2);
      await page.getByRole('radio', { name: 'Package options' }).click();
      const add = page.getByRole('button', { name: /add .*option/i });
      for (let i = 0; i < 3; i += 1) await add.click();
    },
  ],
  ['promptpay', (page) => step(page, 3)],
];

async function measure(page: Page, message = '') {
  const region = page.getByRole('region', { name: 'Listing form' });
  // Wait for the smooth scroll to end
  let last = -1;
  await expect
    .poll(
      async () => {
        const top = await region.evaluate((el) => el.scrollTop);
        const still = top === last;
        last = top;
        return still;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return region.evaluate((area, message) => {
    const scrolled: string[] = [];
    for (let el = area.parentElement; el; el = el.parentElement) {
      if (el.scrollTop !== 0) {
        scrolled.push(`${el.tagName}.${el.className} ${el.scrollTop}`);
      }
    }
    const box = area.getBoundingClientRect();
    // The video link shows its error in a live region, not an alert
    const alert = [
      ...area.querySelectorAll(
        '[role="alert"], [aria-live] p.text-destructive, p.text-destructive',
      ),
    ]
      .filter((el) => el.textContent?.includes(message))
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.height > 0)
      .sort((a, b) => a.top - b.top)[0];
    const shell = area.parentElement!.parentElement!;
    return {
      shellOverflow: shell.scrollHeight - shell.clientHeight,
      scrolled,
      areaTop: Math.round(box.top),
      areaBottom: Math.round(box.bottom),
      alertTop: alert ? Math.round(alert.top) : null,
      alertBottom: alert ? Math.round(alert.bottom) : null,
    };
  }, message);
}

test.describe('A failed save of the Listing form', () => {
  test.skip(!SERVICE_KEY, 'Needs a local Supabase with a service role key');

  const admin = createClient(
    SUPABASE_URL || 'http://x.test',
    SERVICE_KEY || 'none',
    CLIENT_OPTIONS,
  );
  const run = crypto.randomBytes(4).toString('hex');
  const slug = `form-errors-${run}`;
  const draftSlug = `form-errors-draft-${run}`;
  const bigSlug = `form-errors-big-${run}`;
  let hostId = '';
  let studioId = '';
  let session: unknown;
  const listingIds: string[] = [];

  test.beforeAll(async () => {
    const email = `e2e-form-errors-${run}@goooodstuff.test`;
    const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: 'Form Host' },
    });
    if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
    hostId = data.user.id;
    await admin
      .from('profiles')
      .update({
        display_name: 'Form Host',
        onboarding_completed: true,
        contact_phone_or_line: '081-234-5678',
      })
      .eq('id', hostId);
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const signedIn = await anon.auth.signInWithPassword({ email, password });
    if (!signedIn.data.session) throw new Error('sign in failed');
    session = signedIn.data.session;

    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Form Studio ${run}`,
        bio: 'E2E studio',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        verification_status: 'approved',
      })
      .select('id')
      .single();
    if (studioError || !studio)
      throw new Error(`studio: ${studioError?.message}`);
    studioId = studio.id;

    const addListing = async (
      listingSlug: string,
      status: 'published' | 'paused',
      maxGroupSize = 4,
    ) => {
      const { data: listing, error: listingError } = await admin
        .from('listings')
        .insert({
          studio_id: studioId,
          slug: listingSlug,
          title: `Form Class ${run}`,
          tagline: 'A class',
          category: 'Craft',
          categories: ['Craft'],
          neighborhood: 'Ari',
          meeting_point: 'Studio',
          google_maps_url: 'https://maps.app.goo.gl/e2e-form',
          price: 500,
          duration_hours: 2,
          max_group_size: maxGroupSize,
          cancellation_policy: 'non_refundable',
          images: [{ url: '/images/preview-default.png', alt: 'Cover' }],
          about: {
            intro: 'A class.',
            steps: [],
            included: [],
            goodToKnow: [],
          },
          ...(status === 'published'
            ? {
                promptpay_qr_url: 'http://127.0.0.1:1/promptpay-qr.png',
                promptpay_account_name: 'Form Studio',
                promptpay_id: '0812345678',
                promptpay_target_type: 'phone',
                promptpay_target: '0812345678',
              }
            : {}),
          status,
        })
        .select('id')
        .single();
      if (listingError || !listing)
        throw new Error(`listing: ${listingError?.message}`);
      listingIds.push(listing.id);
      const start = new Date(Date.now() + 5 * 86_400_000);
      start.setUTCHours(4, 0, 0, 0);
      const { error: sessionError } = await admin.from('sessions').insert({
        listing_id: listing.id,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 2 * 3_600_000).toISOString(),
        capacity: 4,
        status: 'open',
      });
      if (sessionError) throw new Error(`session: ${sessionError.message}`);
    };
    await addListing(slug, 'published');
    await addListing(draftSlug, 'paused');
    await addListing(bigSlug, 'published', 40);
  });

  test.afterAll(async () => {
    for (const id of listingIds) {
      await admin.from('sessions').delete().eq('listing_id', id);
      await admin.from('listings').delete().eq('id', id);
    }
    if (studioId) await admin.from('studios').delete().eq('id', studioId);
    if (hostId) await admin.auth.admin.deleteUser(hostId);
  });

  test.beforeEach(async ({ context }) => {
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
  });

  async function failSave(page: Page, name: string, breakIt: Break) {
    const draft = name === 'promptpay';
    const listing =
      name === 'schedule-group-size' ? bigSlug : draft ? draftSlug : slug;
    await page.goto(`/host/${listing}/edit`);
    await expect(page.locator('#host-workshop-title')).toHaveValue(/Form/);
    await breakIt(page);
    // Save from the far end of the step, so the form has to scroll to the field
    await page
      .getByRole('region', { name: 'Listing form' })
      .evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
    await page
      .getByRole('button', {
        name: draft ? 'PUBLISH WORKSHOP' : 'SAVE CHANGES',
      })
      .click();
    await expect(page.getByText(/Please fix \d+ highlighted/)).toBeVisible();
    const result = await measure(
      page,
      name === 'schedule-sessions-after-add' ? 'upcoming session' : '',
    );
    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${name}.png`),
      });
    }
    return result;
  }

  for (const [name, breakIt] of CASES) {
    test(`scrolls only the form to the ${name} error`, async ({ page }) => {
      const result = await failSave(page, name, breakIt);
      expect(result.scrolled).toEqual([]);
      // The shell has nothing to scroll, so a later focus cannot move it either
      expect(result.shellOverflow).toBe(0);
      await expect(
        page.getByRole('button', { name: 'Back to Host Studio' }),
      ).toBeInViewport({ ratio: 1 });
      expect(result.alertTop).not.toBeNull();
      expect(result.alertTop!).toBeGreaterThanOrEqual(result.areaTop);
      expect(result.alertBottom!).toBeLessThanOrEqual(result.areaBottom);
    });
  }

  test('the new Listing form keeps the header with every error at once', async ({
    page,
  }) => {
    await page.goto('/host/new');
    await step(page, 2);
    await page.getByRole('radio', { name: 'Package options' }).click();
    await step(page, 3);
    await page.getByRole('button', { name: 'PUBLISH WORKSHOP' }).click();
    await expect(page.getByText(/Please fix \d+ highlighted/)).toBeVisible();
    const result = await measure(page);
    if (SCREENSHOT_DIR) {
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'new-form.png'),
      });
    }
    expect(result.scrolled).toEqual([]);
    expect(result.shellOverflow).toBe(0);
    await expect(
      page.getByRole('button', { name: 'Back to Host Studio' }),
    ).toBeInViewport({ ratio: 1 });
  });

  test.describe('in the installed app with the keyboard open', () => {
    test.use({ hasTouch: true, isMobile: true });

    for (const name of ['title', 'description', 'location', 'price']) {
      test(`keeps the header for the ${name} error`, async ({
        page,
        context,
      }) => {
        await context.addInitScript(() =>
          Object.defineProperty(navigator, 'standalone', { value: true }),
        );
        const breakIt = CASES.find(([n]) => n === name)![1];
        const save: Break = async (p) => {
          await breakIt(p);
          await p.setViewportSize({ width: 390, height: 500 });
        };
        const result = await failSave(page, name, save);
        // The keyboard handler centres the focused field 300 ms after focus
        await page.waitForTimeout(800);
        expect((await measure(page)).scrolled).toEqual([]);
        expect(result.scrolled).toEqual([]);
        await expect(
          page.getByRole('button', { name: 'Back to Host Studio' }),
        ).toBeInViewport({ ratio: 1 });
      });
    }
  });
});
