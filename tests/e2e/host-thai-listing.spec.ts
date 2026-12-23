import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Browser } from '@playwright/test';
import { test, expect } from './fixtures';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.VITE_SUPABASE_URL?.trim() ?? '';
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const STORAGE_KEY = `sb-${new URL(SUPABASE_URL || 'http://x').hostname.split('.')[0]}-auth-token`;
const CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;
// Any image will do as the cover photo
const PHOTO = path.resolve(
  process.cwd(),
  'tests/e2e/assets/promptpay-0812345678.png',
);

const LABELS = {
  'th-TH': {
    photos: 'อัปโหลดรูปกิจกรรม',
    next: 'ถัดไป',
    calendar: 'ปฏิทินรายเดือน',
    nextMonth: 'เดือนถัดไป',
    apply: /^เพิ่ม 1 รอบ/,
    publish: 'เผยแพร่กิจกรรม',
  },
  'en-US': {
    photos: 'Upload workshop photos',
    next: 'NEXT',
    calendar: 'Month calendar',
    nextMonth: 'Next month',
    apply: /^Apply 1 round/,
    publish: 'PUBLISH WORKSHOP',
  },
} as const;

test.describe('Host Studio in Thai (#667)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const token = crypto.randomBytes(4).toString('hex');
  const email = `e2e-thai-host-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  let hostId = '';
  let studioId = '';
  let session: unknown = null;

  test.beforeAll(async () => {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(error?.message);
    hostId = data.user.id;
    await admin
      .from('profiles')
      .update({ display_name: 'Thai Host', onboarding_completed: true })
      .eq('id', hostId);
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Thai Studio ${token}`,
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        default_google_maps_url: 'https://maps.app.goo.gl/AriClayLab',
      })
      .select('id')
      .single();
    if (!studio) throw new Error(studioError?.message);
    studioId = studio.id as string;
    const anon = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const signIn = await anon.auth.signInWithPassword({ email, password });
    if (!signIn.data.session) throw new Error(signIn.error?.message);
    session = signIn.data.session;
  });

  test.afterAll(async () => {
    if (studioId) {
      await admin.from('listings').delete().eq('studio_id', studioId);
      await admin.from('studios').delete().eq('id', studioId);
    }
    if (hostId) await admin.auth.admin.deleteUser(hostId);
  });

  async function publish(
    browser: Browser,
    locale: keyof typeof LABELS,
    title: string,
  ) {
    const labels = LABELS[locale];
    // The profile's language wins over the device's, and both runs use one Host
    await admin
      .from('profiles')
      .update({ language: locale.slice(0, 2) })
      .eq('id', hostId);
    const context = await browser.newContext({ locale });
    // The Vite dev server has no Worker, so the flag answer is given here
    await context.route('**/api/flags', (route) =>
      route.fulfill({ json: { 'thai-language': true } }),
    );
    await context.addInitScript(
      ({ key, serialized }) => window.localStorage.setItem(key, serialized),
      { key: STORAGE_KEY, serialized: JSON.stringify(session) },
    );
    const page = await context.newPage();
    await page.goto('/host/new');

    await page.getByLabel(labels.photos).setInputFiles(PHOTO);
    await expect(
      page.locator('img[src*="/listing-covers/"]').first(),
    ).toBeVisible();
    await page.locator('#host-workshop-title').fill(title);
    await page.locator('#host-description').fill('ปั้นเซรามิกกลุ่มเล็ก');
    await page.getByRole('button', { name: labels.next, exact: true }).click();

    await page.getByRole('button', { name: labels.nextMonth }).click();
    await page
      .getByLabel(labels.calendar)
      .locator('button:not([disabled])')
      .nth(4)
      .click();
    await page.getByRole('button', { name: '14:00', exact: true }).click();
    await page.getByRole('button', { name: labels.apply }).click();
    await page.getByRole('button', { name: labels.next, exact: true }).click();

    await page.getByRole('button', { name: labels.publish }).click();
    await expect(page).toHaveURL(/\/host$/);
    await expect(page.getByText(title).first()).toBeVisible();
    await context.close();

    const { data, error } = await admin
      .from('listings')
      .select('category, cancellation_policy, status')
      .eq('studio_id', studioId)
      .eq('title', title)
      .single();
    if (!data) throw new Error(error?.message);
    return data;
  }

  test('a Listing published in Thai stores the same values as in English', async ({
    browser,
  }) => {
    const thai = await publish(browser, 'th-TH', `เวิร์กช็อปเซรามิก ${token}`);
    const english = await publish(browser, 'en-US', `Pottery ${token}`);

    expect(thai).toEqual(english);
    expect(thai).toEqual({
      category: 'Craft',
      cancellation_policy: 'non_refundable',
      status: 'published',
    });
  });
});
