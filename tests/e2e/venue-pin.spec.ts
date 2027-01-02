import crypto from 'node:crypto';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';
import { buildPlaceFiles, type PlaceRow } from '../../src/utils/placeIndex';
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
const LINK =
  'https://www.google.com/maps/place/River+City+Bangkok/@13.7219,100.4907,14z/data=!8m2!3d13.7302124!4d100.5132654';

test.describe('Host venue pin', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, CLIENT_OPTIONS);
  const token = crypto.randomBytes(4).toString('hex');
  const email = `e2e-venue-pin-${token}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;
  const placeName = `Zyx${token} Clay House`;
  const slug = `venue-pin-${token}`;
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
      .update({ display_name: 'Pin Host', onboarding_completed: true })
      .eq('id', hostId);
    const { data: studio, error: studioError } = await admin
      .from('studios')
      .insert({
        owner_id: hostId,
        name: `Pin Studio ${token}`,
        bio: 'Clay',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();
    if (studioError) throw new Error(studioError.message);
    studioId = studio.id;
    const { error: listingError } = await admin.from('listings').insert({
      studio_id: studioId,
      slug,
      title: `Pin Workshop ${token}`,
      category: 'Craft',
      categories: ['Craft'],
      neighborhood: 'Ari',
      meeting_point: 'Soi Ari 4',
      price: 0,
      status: 'paused',
    });
    if (listingError) throw new Error(listingError.message);
    const client = createClient(SUPABASE_URL, ANON_KEY, CLIENT_OPTIONS);
    const signedIn = await client.auth.signInWithPassword({ email, password });
    session = signedIn.data.session;
  });

  test.afterAll(async () => {
    await admin.from('listings').delete().eq('studio_id', studioId);
    await admin.from('studios').delete().eq('id', studioId);
    if (hostId) await admin.auth.admin.deleteUser(hostId);
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [STORAGE_KEY, JSON.stringify(session)] as const,
    );
    // The Vite dev server has no Worker, so the flag answer is given here
    await page.route('**/api/flags', (route) =>
      route.fulfill({ json: { 'venue-pin': true } }),
    );
    const row: PlaceRow = [placeName, 'Charoen Krung 30', 13.7281, 100.5148, 1];
    const { first, files } = buildPlaceFiles([row]);
    await page.route('**/object/public/places/**', (route) =>
      route.fulfill({
        contentType: 'application/gzip',
        body: gzipSync(
          JSON.stringify(
            route.request().url().endsWith('/index.json.gz')
              ? { folder: 'e2e', first }
              : files[0],
          ),
        ),
      }),
    );
    // An empty map, so the test does not need the tile server
    await page.route('https://tiles.openfreemap.org/**', (route) =>
      route.request().url().endsWith('/planet')
        ? route.fulfill({
            json: {
              tilejson: '3.0.0',
              attribution: '<a href="#osm">OpenStreetMap</a>',
              tiles: ['https://tiles.openfreemap.org/empty/{z}/{x}/{y}.pbf'],
            },
          })
        : route.fulfill({ status: 204 }),
    );
  });

  const openStep = async (page: Page) => {
    await page.goto(`/host/${slug}/edit?step=meeting_point`);
    await expect(page.locator('#wizard-meeting-point')).toBeVisible();
  };
  const shot = async (page: Page, name: string) => {
    if (SCREENSHOT_DIR) {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}.png` });
    }
  };
  const marker = (page: Page) => page.locator('.maplibregl-marker');

  test('typing finds a place and pins it', async ({ page }) => {
    await openStep(page);
    await page.locator('#wizard-meeting-point').fill(`zyx${token}`);
    await page.getByRole('option', { name: placeName }).click();
    await expect(page.locator('#wizard-meeting-point')).toHaveValue(
      `${placeName}, Charoen Krung 30`,
    );
    await expect(marker(page)).toBeVisible();
    await shot(page, 'typed');
  });

  test('a pasted link fills the name and the pin, and both are saved', async ({
    page,
  }) => {
    await openStep(page);
    await page.locator('#wizard-meeting-point').fill(LINK);
    await expect(page.locator('#wizard-meeting-point')).toHaveValue(
      'River City Bangkok',
    );
    await expect(marker(page)).toBeVisible();
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await shot(page, 'pasted');

    const row = async () =>
      (
        await admin
          .from('listings')
          .select('meeting_point, google_maps_url, venue_lat, venue_lng')
          .eq('slug', slug)
          .single()
      ).data;
    await page.getByRole('button', { name: /^Save/ }).first().click();
    await expect.poll(row).toEqual({
      meeting_point: 'River City Bangkok',
      google_maps_url: LINK,
      venue_lat: 13.7302124,
      venue_lng: 100.5132654,
    });

    await openStep(page);
    await expect(marker(page)).toBeVisible();
  });

  test('a tap on the map places the pin, and it can be removed', async ({
    page,
  }) => {
    await admin
      .from('listings')
      .update({ venue_lat: null, venue_lng: null, google_maps_url: null })
      .eq('slug', slug);
    await openStep(page);
    await page.getByRole('button', { name: 'Set the pin on the map' }).click();
    const map = page.getByTestId('venue-map');
    await expect(map.locator('canvas')).toBeVisible();
    // The credits stay one tap away: the map data's licence needs them
    const credit = map.getByRole('link', { name: 'OpenStreetMap' });
    await expect(credit).toBeHidden();
    await map.locator('.maplibregl-ctrl-attrib-button').click();
    await expect(credit).toBeVisible();
    await map.locator('.maplibregl-ctrl-attrib-button').click();
    await expect(credit).toBeHidden();
    await expect(marker(page)).toHaveCount(0);
    await map.click({ position: { x: 150, y: 90 } });
    await expect(marker(page)).toBeVisible();
    await page.getByRole('button', { name: 'Remove pin' }).click();
    await expect(marker(page)).toHaveCount(0);

    // A share from the phone app has the address but no coordinates
    await page
      .locator('#wizard-meeting-point')
      .fill('https://maps.google.com/?q=Clay+House,+Soi+Ari+4&ftid=0x1:0x2');
    await expect(page.locator('#wizard-meeting-point')).toHaveValue(
      'Clay House, Soi Ari 4',
    );
    await expect(
      page.getByText('This link has no exact location.'),
    ).toBeVisible();
    await map.click({ position: { x: 150, y: 90 } });
    await expect(marker(page)).toBeVisible();
  });

  test('with the flag off, the address is plain text', async ({ page }) => {
    await page.route('**/api/flags', (route) => route.fulfill({ json: {} }));
    const searches: string[] = [];
    page.on('request', (request) => {
      if (/public\/places|openfreemap|google-maps-link/.test(request.url())) {
        searches.push(request.url());
      }
    });
    const flags = page.waitForResponse('**/api/flags');
    await openStep(page);
    await flags;
    await page.locator('#wizard-meeting-point').fill(LINK);
    await expect(page.locator('#wizard-meeting-point')).toHaveValue(LINK);
    await page.locator('#wizard-meeting-point').fill(`zyx${token}`);
    await expect(
      page.getByRole('button', { name: 'Set the pin on the map' }),
    ).toHaveCount(0);
    // Longer than the 350 ms search delay
    await page.waitForTimeout(600);
    expect(searches).toEqual([]);
  });
});
