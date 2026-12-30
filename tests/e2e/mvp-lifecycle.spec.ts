import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { type Browser, type BrowserContext, type Page } from '@playwright/test';
import { test, expect } from './fixtures';
import {
  createClient,
  type Session as SupabaseSession,
  type SupabaseClient,
} from '@supabase/supabase-js';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required env var ${name}. Ensure .env.local has Supabase credentials before running E2E tests.`,
    );
  }
  return value;
}

const SUPABASE_URL = requireEnv('VITE_SUPABASE_URL');
const SUPABASE_ANON_KEY = requireEnv('VITE_SUPABASE_ANON_KEY');
const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
const SUPABASE_STORAGE_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR?.trim() || '';

const NODE_CLIENT_OPTIONS = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
} as const;

interface CreatedRoleUser {
  id: string;
  email: string;
  password: string;
  displayName: string;
  session: SupabaseSession;
}

async function createAuthedUser(
  adminClient: SupabaseClient,
  options: {
    role: 'admin' | 'host' | 'guest';
    displayName: string;
    contact?: string;
    isAdmin?: boolean;
  },
): Promise<CreatedRoleUser> {
  const suffix = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const email = `e2e-${options.role}-${suffix}@goooodstuff.test`;
  const password = `E2ePass!${crypto.randomBytes(10).toString('hex')}`;

  const { data: created, error: createError } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: options.displayName },
    });

  if (createError || !created.user) {
    throw new Error(
      `Failed to create ${options.role} user: ${createError?.message ?? 'unknown error'}`,
    );
  }

  const userId = created.user.id;
  const profilePatch: Record<string, unknown> = {
    display_name: options.displayName,
    onboarding_completed: true,
  };
  if (options.isAdmin) {
    profilePatch.is_admin = true;
  }
  if (options.contact) {
    profilePatch.contact_phone_or_line = options.contact;
  }

  const { error: profileError } = await adminClient
    .from('profiles')
    .update(profilePatch)
    .eq('id', userId);

  if (profileError) {
    throw new Error(
      `Failed to update ${options.role} profile: ${profileError.message}`,
    );
  }

  const anonClient = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    NODE_CLIENT_OPTIONS,
  );
  const { data: signInData, error: signInError } =
    await anonClient.auth.signInWithPassword({ email, password });

  if (signInError || !signInData.session) {
    throw new Error(
      `Failed to sign in ${options.role} user: ${signInError?.message ?? 'missing session'}`,
    );
  }

  return {
    id: userId,
    email,
    password,
    displayName: options.displayName,
    session: signInData.session,
  };
}

async function createRoleContext(
  browser: Browser,
  session: SupabaseSession | null,
  consoleErrors: string[],
  pageErrors: string[],
  roleLabel: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });

  // This spec covers checkout and Host review without the Slip Check; slip-check.spec.ts covers it
  await context.route('**/api/flags', (route) =>
    route.fulfill({ json: { 'slip-check': false } }),
  );

  if (session) {
    await context.addInitScript(
      ({ key, serialized }) => {
        window.localStorage.setItem(key, serialized);
      },
      {
        key: SUPABASE_STORAGE_KEY,
        serialized: JSON.stringify(session),
      },
    );
  }

  const page = await context.newPage();
  page.on('console', (msg) => {
    // The local PostgREST rejects the apikey query parameter of the preload fetch with a 400; the hosted gateway strips it.
    const isLocalApikeyQuery =
      msg.location().url.includes('/rest/v1/') &&
      msg.location().url.includes('apikey=');
    if (msg.type() === 'error' && !isLocalApikeyQuery) {
      consoleErrors.push(`[${roleLabel}] console.error: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(`[${roleLabel}] pageerror: ${err.message}`);
  });

  return { context, page };
}

async function assertNoBrokenImages(
  page: Page,
  screenLabel: string,
): Promise<void> {
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    return imgs.every((img) => {
      const style = window.getComputedStyle(img);
      if (style.display === 'none' || style.visibility === 'hidden')
        return true;
      return img.complete;
    });
  });

  const broken = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    return imgs
      .filter((img) => {
        const style = window.getComputedStyle(img);
        if (style.display === 'none' || style.visibility === 'hidden') {
          return false;
        }
        return !img.complete || img.naturalWidth === 0;
      })
      .map((img) => ({
        src: img.getAttribute('src'),
        alt: img.getAttribute('alt'),
      }));
  });

  expect(
    broken,
    `Broken images detected on "${screenLabel}": ${JSON.stringify(broken)}`,
  ).toEqual([]);
}

async function saveScreenshotIfEnabled(
  page: Page,
  filename: string,
): Promise<void> {
  if (!SCREENSHOT_DIR) return;
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, filename),
    fullPage: false,
  });
}

async function generateWorkshopPhotoPng(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const width = 400;
    const height = 500;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');

    ctx.fillStyle = '#f3eadf';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#3ef048';
    ctx.fillRect(40, 40, width - 80, height - 80);
    ctx.fillStyle = '#121318';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Ari Clay Lab', width / 2, height / 2);

    return canvas.toDataURL('image/png');
  });

  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

async function generatePromptPayQrPng(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const size = 280;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    // Outer PromptPay navy frame
    ctx.strokeStyle = '#113566';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, size - 20, size - 20);

    const modules = 21;
    const margin = 28;
    const cell = Math.floor((size - margin * 2) / modules);

    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const center = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          ctx.fillStyle = border || center ? '#121318' : '#ffffff';
          ctx.fillRect(
            margin + (c0 + c) * cell,
            margin + (r0 + r) * cell,
            cell,
            cell,
          );
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, modules - 7);
    drawFinder(modules - 7, 0);

    // Deterministic data modules
    for (let r = 0; r < modules; r++) {
      for (let c = 0; c < modules; c++) {
        const inFinder =
          (r < 8 && c < 8) ||
          (r < 8 && c >= modules - 8) ||
          (r >= modules - 8 && c < 8);
        if (inFinder) continue;
        if ((r * 7 + c * 13 + r * c) % 3 === 0) {
          ctx.fillStyle = '#121318';
          ctx.fillRect(margin + c * cell, margin + r * cell, cell, cell);
        }
      }
    }

    // Center PromptPay mark
    ctx.fillStyle = '#113566';
    ctx.fillRect(size / 2 - 22, size / 2 - 14, 44, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TH QR', size / 2, size / 2);

    return canvas.toDataURL('image/png');
  });

  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

async function generateTransferSlipPng(
  page: Page,
  studioName: string,
  amountText: string,
): Promise<Buffer> {
  const dataUrl = await page.evaluate(
    ({ studio, amount }) => {
      const width = 420;
      const height = 560;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D canvas unavailable');

      // Card background
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, width, height);

      // Emerald Thai banking app header
      ctx.fillStyle = '#0f8b4c';
      ctx.fillRect(0, 0, width, 118);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('K PLUS · PromptPay', 28, 52);
      ctx.font = '600 15px sans-serif';
      ctx.fillStyle = '#d1fae5';
      ctx.fillText('Transfer Successful · โอนเงินสำเร็จ', 28, 84);

      // White receipt body
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(24, 140, width - 48, 384);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 140, width - 48, 384);

      // Amount highlight
      ctx.fillStyle = '#64748b';
      ctx.font = '600 13px sans-serif';
      ctx.fillText('AMOUNT TRANSFERRED', 46, 182);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText(amount, 46, 228);

      // Divider
      ctx.strokeStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(46, 254);
      ctx.lineTo(width - 46, 254);
      ctx.stroke();

      // Metadata rows
      const rows: Array<[string, string]> = [
        ['From', 'Somchai Guest (KBank)'],
        ['To', studio],
        ['PromptPay ID', '081-234-5678'],
        ['Fee', '฿0.00'],
        ['Ref No.', 'BKK2026120600950'],
      ];

      let y = 294;
      for (const [label, value] of rows) {
        ctx.fillStyle = '#64748b';
        ctx.font = '500 14px sans-serif';
        ctx.fillText(label, 46, y);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(value, 168, y);
        y += 38;
      }

      // Verified stamp
      ctx.fillStyle = '#ecfdf5';
      ctx.fillRect(46, 466, width - 92, 36);
      ctx.fillStyle = '#047857';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('✓ Verified Thai PromptPay e-Slip', 62, 489);

      return canvas.toDataURL('image/png');
    },
    { studio: studioName, amount: amountText },
  );

  return Buffer.from(dataUrl.replace(/^data:image\/png;base64,/, ''), 'base64');
}

async function listAndRemoveUserStorage(
  adminClient: SupabaseClient,
  bucket: string,
  folderPrefix: string,
): Promise<void> {
  const { data: items, error } = await adminClient.storage
    .from(bucket)
    .list(folderPrefix, { limit: 100 });
  if (error || !items || items.length === 0) return;

  const pathsToRemove: string[] = [];
  for (const item of items) {
    if (!item.name) continue;
    if (item.id === null) {
      // Nested folder — recurse one level
      await listAndRemoveUserStorage(
        adminClient,
        bucket,
        `${folderPrefix}/${item.name}`,
      );
    } else {
      pathsToRemove.push(`${folderPrefix}/${item.name}`);
    }
  }

  if (pathsToRemove.length > 0) {
    await adminClient.storage.from(bucket).remove(pathsToRemove);
  }
}

test.describe('T10 (#48): Full Multi-Role Production MVP E2E Lifecycle', () => {
  const adminClient = createClient(
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    NODE_CLIENT_OPTIONS,
  );

  const runToken = crypto.randomBytes(3).toString('hex');
  const studioName = `Ari Clay Lab ${runToken}`;
  const listingTitle = `BKK Pottery Wheel ปั้นเซรามิก ${runToken}`;
  const reviewComment = 'Amazing Bangkok session! สนุกมากครับ';

  let adminUser: CreatedRoleUser | null = null;
  let hostUser: CreatedRoleUser | null = null;
  let guestUser: CreatedRoleUser | null = null;
  let createdStudioId: string | null = null;
  let createdListingId: string | null = null;
  let createdListingSlug: string | null = null;

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const openContexts: BrowserContext[] = [];

  test.beforeAll(async () => {
    adminUser = await createAuthedUser(adminClient, {
      role: 'admin',
      displayName: 'Nok Platform Admin',
      contact: '081-000-0001',
      isAdmin: true,
    });
    hostUser = await createAuthedUser(adminClient, {
      role: 'host',
      displayName: 'Mint Clay Host',
      contact: '081-234-5678',
    });
    guestUser = await createAuthedUser(adminClient, {
      role: 'guest',
      displayName: 'Somchai Guest',
      contact: '089-555-0199',
    });

    // Create a pending Studio for the Host so Step 2 tests real Admin verification
    const { data: studioRow, error: studioError } = await adminClient
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: studioName,
        bio: 'Independent stoneware pottery collective tucked in Soi Ari 4, Bangkok.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft', 'Culture'],
        custom_categories: ['Ceramics'],
        verification_status: 'pending',
      })
      .select('id')
      .single();

    if (studioError || !studioRow) {
      throw new Error(
        `Failed to seed pending Studio: ${studioError?.message ?? 'unknown error'}`,
      );
    }
    createdStudioId = studioRow.id as string;
  });

  test.afterAll(async () => {
    for (const ctx of openContexts) {
      await ctx.close().catch(() => {});
    }
    openContexts.length = 0;

    // Clean up Storage files uploaded by Host & Guest
    if (hostUser) {
      await listAndRemoveUserStorage(
        adminClient,
        'promptpay-qrs-private',
        hostUser.id,
      ).catch(() => {});
      await listAndRemoveUserStorage(
        adminClient,
        'listing-covers',
        hostUser.id,
      ).catch(() => {});
      await listAndRemoveUserStorage(
        adminClient,
        'listing-assets',
        hostUser.id,
      ).catch(() => {});
    }
    if (guestUser) {
      await listAndRemoveUserStorage(
        adminClient,
        'transfer-slips',
        guestUser.id,
      ).catch(() => {});
    }

    // Clean up relational records cleanly before deleting auth users
    if (createdListingId) {
      await adminClient
        .from('reviews')
        .delete()
        .eq('listing_id', createdListingId);
      await adminClient
        .from('bookings')
        .delete()
        .eq('listing_id', createdListingId);
      await adminClient
        .from('sessions')
        .delete()
        .eq('listing_id', createdListingId);
      await adminClient.from('listings').delete().eq('id', createdListingId);
    }
    if (createdStudioId) {
      await adminClient.from('studios').delete().eq('id', createdStudioId);
    }

    const userIds = [guestUser?.id, hostUser?.id, adminUser?.id].filter(
      (id): id is string => Boolean(id),
    );
    for (const userId of userIds) {
      const { error } = await adminClient.auth.admin.deleteUser(userId);
      if (error) {
        console.warn(
          `E2E cleanup warning for user ${userId}: ${error.message}`,
        );
      }
    }
  });

  test('executes full Admin, Host, and Guest lifecycle with zero errors', async ({
    browser,
  }) => {
    expect(adminUser).toBeTruthy();
    expect(hostUser).toBeTruthy();
    expect(guestUser).toBeTruthy();

    // Create isolated browser contexts for each role
    const anonCtx = await createRoleContext(
      browser,
      null,
      consoleErrors,
      pageErrors,
      'anon',
    );
    const adminCtx = await createRoleContext(
      browser,
      adminUser!.session,
      consoleErrors,
      pageErrors,
      'admin',
    );
    const hostCtx = await createRoleContext(
      browser,
      hostUser!.session,
      consoleErrors,
      pageErrors,
      'host',
    );
    const guestCtx = await createRoleContext(
      browser,
      guestUser!.session,
      consoleErrors,
      pageErrors,
      'guest',
    );
    openContexts.push(
      anonCtx.context,
      adminCtx.context,
      hostCtx.context,
      guestCtx.context,
    );

    const anonPage = anonCtx.page;
    const adminPage = adminCtx.page;
    const hostPage = hostCtx.page;
    const guestPage = guestCtx.page;

    // -------------------------------------------------------------------------
    // 1. Public unauthenticated browsing & /activity/:slug -> /listings/:slug
    // -------------------------------------------------------------------------
    await anonPage.goto('/discover');
    await expect(anonPage.getByText(/listings/i).first()).toBeVisible();
    await assertNoBrokenImages(anonPage, 'Public Discover');

    // -------------------------------------------------------------------------
    // 2. Host Verification via /admin
    // -------------------------------------------------------------------------
    await hostPage.goto('/host');
    const studioProfileLink = hostPage.getByRole('link', {
      name: new RegExp(studioName),
    });
    await expect(studioProfileLink).toBeVisible();
    await expect(studioProfileLink.getByText('Pending')).toBeVisible();
    await studioProfileLink.click();
    await expect(hostPage).toHaveURL(/\/host\/studio$/);
    await expect(hostPage.getByText('Verification in review')).toBeVisible();
    await expect(
      hostPage.getByText(
        /Our team is reviewing your Studio\. You can publish free workshops now/i,
      ),
    ).toBeVisible();

    await hostPage.goto('/host/new?step=pricing');
    await expect(hostPage.locator('#host-price')).toHaveValue('0');
    await hostPage.locator('#host-price').fill('950');
    await expect(
      hostPage.getByText(/Host Verification is pending review/i),
    ).toBeVisible();
    await hostPage.goto('/host/new?step=dates');
    await expect(
      hostPage.getByRole('button', { name: 'Add start time' }),
    ).toBeVisible();

    await adminPage.goto('/admin');
    const pendingStudioCard = adminPage
      .locator('article')
      .filter({ hasText: studioName })
      .first();
    await expect(pendingStudioCard).toBeVisible();
    await assertNoBrokenImages(adminPage, 'Admin Host Verification Queue');
    await saveScreenshotIfEnabled(adminPage, '01-admin-verification.png');

    await pendingStudioCard.getByRole('button', { name: 'Approve' }).click();
    await expect(adminPage.getByText(`Approved "${studioName}"`)).toBeVisible();
    // Switch to Approved tab to confirm persistence
    await adminPage.getByRole('tab', { name: /Approved/i }).click();
    await expect(
      adminPage.locator('article').filter({ hasText: studioName }).first(),
    ).toBeVisible();

    // -------------------------------------------------------------------------
    // 3. Approved Host creates & publishes paid Listing (฿950, Non-refundable)
    //    via the 14-step wizard with cover photo, Google Maps link, session & QR
    // -------------------------------------------------------------------------
    await hostPage.goto('/host/new');
    await expect(hostPage.locator('#wizard-workshop-title')).toBeVisible();

    // Step 1.1: About your workshop
    await hostPage.locator('#wizard-workshop-title').fill(listingTitle);
    await hostPage
      .locator('#wizard-workshop-description')
      .fill(
        'Small-group Bangkok pottery wheel workshop with chilled Thai herbal tea.',
      );
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // Step 1.2: Who's hosting
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // Step 1.3: Meeting point
    await hostPage
      .locator('#wizard-meeting-point')
      .fill('Soi Ari 4, Ari, Bangkok 10400');
    await hostPage
      .locator('#wizard-meeting-note')
      .fill('Soi Ari 4, 2 min from BTS Ari');
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // Step 1.4: Photos & video (minimum 3 photos)
    const coverPhotoBuffer = await generateWorkshopPhotoPng(hostPage);
    await hostPage
      .locator('input[aria-label="Upload workshop photos"]')
      .setInputFiles(
        [1, 2, 3].map((n) => ({
          name: `pottery-cover-${n}-${runToken}.png`,
          mimeType: 'image/png',
          buffer: coverPhotoBuffer,
        })),
      );
    await expect(
      hostPage.locator(
        '[data-wizard-step="photos"] img[src*="/storage/v1/object/public/listing-covers/"]',
      ),
    ).toHaveCount(3);
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // Step 07: Duration (default 120 min), Step 08: Itinerary, Step 09: Included
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // Step 10: Dates & times (/host/new starts at 0 sessions; pick a date >48h out)
    const calendarDays = hostPage
      .getByLabel('Month calendar')
      .locator('button:not([disabled])');
    if ((await calendarDays.count()) < 5) {
      await hostPage.getByRole('button', { name: 'Next month' }).click();
    }
    await calendarDays.nth(4).click();
    await hostPage.getByRole('button', { name: 'Add start time' }).click();
    await hostPage
      .getByRole('button', { name: '2:00 PM', exact: true })
      .click();
    await hostPage
      .getByRole('button', { name: 'Apply times', exact: true })
      .click();
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // Step 11: Pricing
    await expect(hostPage.locator('#host-price')).toBeEnabled();
    await hostPage.locator('#host-price').fill('950');
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // Step 12: Discounts (optional) -> Step 13: Upload bank QR
    await hostPage
      .getByRole('button', { name: 'Continue', exact: true })
      .click();

    // New Listings default to Non-refundable and display the direct-contact policy card
    await expect(
      hostPage.getByText('Non-refundable', { exact: true }),
    ).toBeVisible();
    await expect(
      hostPage.getByRole('radio', { name: '24h Free Cancellation' }),
    ).toHaveCount(0);

    // Upload real generated Static PromptPay QR PNG to Supabase Storage
    const qrPngBuffer = await generatePromptPayQrPng(hostPage);
    await hostPage
      .locator('input[aria-label="Upload PromptPay QR image"]')
      .setInputFiles({
        name: `promptpay-${runToken}.png`,
        mimeType: 'image/png',
        buffer: qrPngBuffer,
      });

    // Wait for uploaded QR preview img backed by Supabase Storage
    const uploadedQrPreview = hostPage.locator(
      'img[alt="Uploaded PromptPay QR preview"]',
    );
    await expect(uploadedQrPreview).toBeVisible();
    await expect(uploadedQrPreview).toHaveAttribute(
      'src',
      /\/storage\/v1\/object\/sign\/promptpay-qrs-private\//,
    );

    await hostPage
      .locator('#workshop-promptpay-qr-account-name')
      .fill(studioName);
    // The generated picture is not a real PromptPay QR: it saves with the warning
    await expect(
      hostPage.getByText(
        'We could not read this QR. Bookings paid to it will need your review.',
      ),
    ).toBeVisible();

    // Step 13 -> Step 14: Preview
    await hostPage
      .getByRole('button', { name: 'Preview', exact: true })
      .click();
    await expect(
      hostPage.getByRole('button', { name: 'Publish workshop' }),
    ).toBeEnabled();

    // Publish Listing -> Step 14 Published celebration screen -> Go to Host Studio
    await hostPage.getByRole('button', { name: 'Publish workshop' }).click();
    await expect(
      hostPage.getByRole('heading', { name: 'Your workshop is live!' }),
    ).toBeVisible();
    await hostPage.getByRole('button', { name: 'Go to Host Studio' }).click();
    await expect(hostPage).toHaveURL(/\/host$/);
    const hostListingCard = hostPage
      .locator('article')
      .filter({ hasText: listingTitle })
      .first();
    await expect(hostListingCard).toBeVisible();
    await expect(hostListingCard.getByText('Published')).toBeVisible();
    await assertNoBrokenImages(hostPage, 'Host Dashboard after Publish');

    // Resolve the created Listing ID and slug directly from Postgres for deterministic checks & cleanup
    const { data: dbListing, error: dbListingError } = await adminClient
      .from('listings')
      .select('id, slug, cancellation_policy')
      .eq('studio_id', createdStudioId!)
      .eq('title', listingTitle)
      .single();

    expect(dbListingError).toBeNull();
    expect(dbListing).toBeTruthy();
    expect(dbListing!.cancellation_policy).toBe('non_refundable');
    createdListingId = dbListing!.id as string;
    createdListingSlug = dbListing!.slug as string;

    // Verify the new paid Listing appears live on /discover
    // The Worker caches the Discover rows for 60 s, so a listing created a moment ago can take a while to show.
    await expect(async () => {
      await anonPage.goto('/discover');
      await expect(anonPage.getByText(listingTitle)).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 80_000, intervals: [2_000, 5_000] });
    await assertNoBrokenImages(anonPage, 'Discover with new published Listing');

    // The CI database starts empty, so the card click and the legacy redirect use the listing created above.
    await anonPage
      .getByRole('link', { name: new RegExp(listingTitle) })
      .first()
      .click();
    await expect(anonPage).toHaveURL(
      new RegExp(`/listings/${createdListingSlug}$`),
    );
    await anonPage.goto(`/activity/${createdListingSlug}`);
    await expect(anonPage).toHaveURL(
      new RegExp(`/listings/${createdListingSlug}$`),
    );
    await expect(
      anonPage.getByRole('link', { name: 'SIGN IN TO BOOK' }),
    ).toBeVisible();
    await assertNoBrokenImages(anonPage, 'Legacy /activity/:slug redirect');

    // -------------------------------------------------------------------------
    // 4. Guest Paid Checkout + Transfer Slip Upload + Seat Hold
    // -------------------------------------------------------------------------
    await guestPage.goto(`/listings/${createdListingSlug}`);
    await expect(
      guestPage.getByRole('heading', { name: listingTitle }),
    ).toBeVisible();
    await expect(guestPage.getByText('฿950').first()).toBeVisible();
    await assertNoBrokenImages(guestPage, 'Listing Detail');

    await guestPage.getByRole('link', { name: 'BOOK NOW' }).click();
    await expect(guestPage).toHaveURL(
      new RegExp(`/listings/${createdListingSlug}/book`),
    );
    await guestPage.getByRole('button', { name: 'CONTINUE' }).click();

    await expect(guestPage).toHaveURL(
      new RegExp(`/listings/${createdListingSlug}/review`),
    );
    await guestPage.locator('#booking-guest-contact').fill('089-555-0199');
    await guestPage
      .locator('#booking-guest-note')
      .fill('First time throwing clay — excited!');
    await guestPage.getByRole('button', { name: 'PROCEED TO PAYMENT' }).click();

    await expect(guestPage).toHaveURL(
      new RegExp(`/listings/${createdListingSlug}/pay`),
    );
    const checkoutQrImg = guestPage.locator('img[alt^="Static PromptPay QR"]');
    await expect(checkoutQrImg).toBeVisible();
    await assertNoBrokenImages(
      guestPage,
      'Paid PromptPay Checkout (before slip)',
    );

    // Upload crisp real PNG Transfer Slip
    const slipPngBuffer = await generateTransferSlipPng(
      guestPage,
      studioName,
      '฿950.00',
    );
    await guestPage
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: `transfer-slip-1-${runToken}.png`,
        mimeType: 'image/png',
        buffer: slipPngBuffer,
      });

    await expect(
      guestPage.locator('img[alt="Uploaded Transfer Slip preview"]'),
    ).toBeVisible();
    await assertNoBrokenImages(
      guestPage,
      'Paid PromptPay Checkout (with slip)',
    );

    // Scroll to show the Transfer Slip preview + Submit CTA clearly in the screenshot
    await guestPage
      .locator('section[aria-label="Upload Transfer Slip"]')
      .scrollIntoViewIfNeeded();
    await saveScreenshotIfEnabled(guestPage, '02-paid-slip-checkout.png');

    await guestPage
      .getByRole('button', { name: /SUBMIT TRANSFER SLIP · ฿950/i })
      .click();

    await expect(guestPage).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    const firstBookingUrl = guestPage.url();
    await expect(
      guestPage.getByRole('heading', { name: 'Pending Host Verification' }),
    ).toBeVisible();
    // Active check-in QR SVG MUST remain hidden while pending host verification
    await expect(
      guestPage.locator('svg[aria-label^="QR code for ticket"]'),
    ).toHaveCount(0);
    await assertNoBrokenImages(guestPage, 'Pending Host Verification screen');

    // -------------------------------------------------------------------------
    // 5. Host Slip Verification & Ticket Unlock (/host/:slug/guests)
    // -------------------------------------------------------------------------
    await hostPage.goto(`/host/${createdListingSlug}/guests`);
    const guestRow = hostPage
      .locator('article')
      .filter({ hasText: 'Somchai Guest' })
      .first();
    await expect(guestRow).toBeVisible();
    await expect(guestRow.getByText('Pending Slip')).toBeVisible();

    await guestRow.getByRole('button', { name: 'View Slip' }).click();
    const slipDialog = hostPage.getByRole('dialog', {
      name: 'Inspect Transfer Slip',
    });
    await expect(slipDialog).toBeVisible();

    const signedSlipImg = slipDialog.locator('img[alt^="Transfer slip from"]');
    await expect(signedSlipImg).toBeVisible();
    await expect(signedSlipImg).toHaveAttribute('src', /token=/);
    await assertNoBrokenImages(hostPage, 'Host Signed Transfer Slip Modal');
    await saveScreenshotIfEnabled(hostPage, '03-host-slip-approve.png');

    await slipDialog.getByRole('button', { name: 'Approve Slip' }).click();
    await expect(slipDialog).toHaveCount(0);
    await expect(
      hostPage
        .locator('article')
        .filter({ hasText: 'Somchai Guest' })
        .first()
        .getByText('Confirmed'),
    ).toBeVisible();

    // Guest reloads Ticket page and verifies unlocked notched Ticket + GS-XXXXX + QR SVG
    await guestPage.goto(firstBookingUrl);
    await expect(
      guestPage.getByRole('heading', { name: "You're going!" }),
    ).toBeVisible();
    await expect(guestPage.locator('.gs-ticket')).toBeVisible();
    await expect(guestPage.getByText(/GS-[A-Z0-9]{5}/)).toBeVisible();
    await expect(
      guestPage.locator('svg[aria-label^="QR code for ticket"]'),
    ).toBeVisible();
    await assertNoBrokenImages(guestPage, 'Guest Unlocked Ticket');

    // -------------------------------------------------------------------------
    // 6. Host Check-In & Guest Verified 5-Star Review
    // -------------------------------------------------------------------------
    // Check-in opens 12 hours before the start, and a Review needs an ended Session
    const { data: attended, error: attendedError } = await adminClient
      .from('bookings')
      .select('session_id, session:sessions ( starts_at, ends_at )')
      .eq('listing_id', createdListingId!)
      .single();
    expect(attendedError).toBeNull();
    const { error: startError } = await adminClient
      .from('sessions')
      .update({
        starts_at: new Date(Date.now() - 3_600_000).toISOString(),
        ends_at: new Date(Date.now() + 3_600_000).toISOString(),
      })
      .eq('id', attended!.session_id);
    expect(startError).toBeNull();
    await hostPage.reload();

    await hostPage
      .locator('article')
      .filter({ hasText: 'Somchai Guest' })
      .first()
      .getByRole('button', { name: 'Check In' })
      .click();
    await expect(
      hostPage
        .locator('article')
        .filter({ hasText: 'Somchai Guest' })
        .first()
        .getByText('Checked In')
        .first(),
    ).toBeVisible();

    const { error: endError } = await adminClient
      .from('sessions')
      .update({
        starts_at: new Date(Date.now() - 7_200_000).toISOString(),
        ends_at: new Date(Date.now() - 3_600_000).toISOString(),
      })
      .eq('id', attended!.session_id);
    expect(endError).toBeNull();

    // Guest visits Listing Review tab and submits verified 5-star review
    await guestPage.goto(`/listings/${createdListingSlug}?tab=review`);
    await expect(
      guestPage.getByRole('heading', { name: 'Write a Review' }),
    ).toBeVisible();
    await guestPage
      .getByRole('button', { name: 'Rate 5 out of 5 stars' })
      .click();
    await guestPage.locator('#listing-review-comment').fill(reviewComment);
    await guestPage.getByRole('button', { name: 'SUBMIT REVIEW' }).click();

    await expect(guestPage.getByText('5.0 · 1 review')).toBeVisible();
    await expect(guestPage.getByText(reviewComment)).toBeVisible();
    await expect(
      guestPage.getByText('You reviewed this listing'),
    ).toBeVisible();
    await assertNoBrokenImages(guestPage, 'Verified Review Live');
    await saveScreenshotIfEnabled(guestPage, '04-verified-review.png');

    // -------------------------------------------------------------------------
    // 7. Guest >24h Self-Cancel & Host Refund Tracking (legacy free_24h Listing)
    // -------------------------------------------------------------------------
    // The next Booking takes the same Session, so it goes back to the future
    const { error: restoreError } = await adminClient
      .from('sessions')
      .update(attended!.session as unknown as Record<string, string>)
      .eq('id', attended!.session_id);
    expect(restoreError).toBeNull();

    // Switch the listing to legacy free_24h in Postgres so the 2nd booking tests self-cancellation & refund flow.
    const { error: legacyPolicyError } = await adminClient
      .from('listings')
      .update({ cancellation_policy: 'free_24h' })
      .eq('id', createdListingId!);
    expect(legacyPolicyError).toBeNull();

    // Pick the furthest future Session (SessionBuilder creates DISCOVER_DATES[3], >48h out)
    const { data: futureSessions, error: sessionsError } = await adminClient
      .from('sessions')
      .select('id, starts_at')
      .eq('listing_id', createdListingId!)
      .order('starts_at', { ascending: false });

    expect(sessionsError).toBeNull();
    expect(futureSessions && futureSessions.length > 0).toBeTruthy();
    const cancelEligibleSessionId = futureSessions![0].id as string;

    await guestPage.goto(
      `/listings/${createdListingSlug}/book?sessionId=${cancelEligibleSessionId}`,
    );
    await guestPage.getByRole('button', { name: 'CONTINUE' }).click();
    await expect(guestPage).toHaveURL(
      new RegExp(`/listings/${createdListingSlug}/review`),
    );
    await guestPage.locator('#booking-guest-contact').fill('089-555-0199');
    await guestPage.getByRole('button', { name: 'PROCEED TO PAYMENT' }).click();

    await expect(guestPage).toHaveURL(
      new RegExp(`/listings/${createdListingSlug}/pay`),
    );
    const secondSlipBuffer = await generateTransferSlipPng(
      guestPage,
      studioName,
      '฿950.00',
    );
    await guestPage
      .locator('input[aria-label="Choose Transfer Slip image"]')
      .setInputFiles({
        name: `transfer-slip-2-${runToken}.png`,
        mimeType: 'image/png',
        buffer: secondSlipBuffer,
      });
    await expect(
      guestPage.locator('img[alt="Uploaded Transfer Slip preview"]'),
    ).toBeVisible();
    await guestPage
      .getByRole('button', { name: /SUBMIT TRANSFER SLIP · ฿950/i })
      .click();

    await expect(guestPage).toHaveURL(/\/booking\/[^/]+\/ticket$/);
    const secondBookingUrl = guestPage.url();
    const secondTicketCode = (
      await guestPage
        .getByText(/GS-[A-Z0-9]{5}/)
        .first()
        .textContent()
    )?.trim();
    expect(secondTicketCode).toMatch(/^GS-[A-Z0-9]{5}$/);

    // Guest self-cancels (>24h before session start) -> Cancelled — Refund Pending
    await guestPage.getByRole('button', { name: 'Cancel Booking' }).click();
    const cancelDialog = guestPage.getByRole('dialog', {
      name: 'Cancel booking confirmation',
    });
    await expect(cancelDialog).toBeVisible();
    await cancelDialog
      .getByRole('button', { name: 'YES, CANCEL BOOKING' })
      .click();

    await expect(cancelDialog).toHaveCount(0);
    await expect(
      guestPage.getByText('Cancelled — Refund Pending').first(),
    ).toBeVisible();
    await assertNoBrokenImages(guestPage, 'Guest Refund Pending');

    // Host opens Guest List -> sees Refund Pending -> clicks Mark Refunded
    await hostPage.goto(`/host/${createdListingSlug}/guests`);
    await hostPage.getByRole('tab', { name: /Refund Pending/i }).click();
    const refundCard = hostPage
      .locator('article')
      .filter({ hasText: secondTicketCode! })
      .first();
    await expect(refundCard).toBeVisible();
    await expect(refundCard.getByText('Refund Pending')).toBeVisible();

    await refundCard.getByRole('button', { name: 'Mark Refunded' }).click();
    await hostPage.getByRole('tab', { name: /Rejected \/ Cancelled/i }).click();
    const refundedCard = hostPage
      .locator('article')
      .filter({ hasText: secondTicketCode! })
      .first();
    await expect(refundedCard).toBeVisible();
    await expect(
      refundedCard.getByText('Refunded · Guest Notified'),
    ).toBeVisible();

    // Guest reloads 2nd booking page -> sees Refunded status
    await guestPage.goto(secondBookingUrl);
    await expect(
      guestPage.getByRole('heading', { name: 'Refunded Booking' }),
    ).toBeVisible();
    await expect(
      guestPage.getByText('The Host confirmed your PromptPay refund transfer.'),
    ).toBeVisible();
    await assertNoBrokenImages(guestPage, 'Guest Refunded Booking');

    // Final strict assertions: zero console errors & zero uncaught page errors across ALL roles
    expect(consoleErrors, 'Expected 0 browser console.error messages').toEqual(
      [],
    );
    expect(pageErrors, 'Expected 0 uncaught pageerror exceptions').toEqual([]);
  });
});
