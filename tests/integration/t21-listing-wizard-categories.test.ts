import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createStudio,
  futureSessionRange,
  uniqueSuffix,
} from './helpers/fixtures';
import {
  createListingWithSessions,
  duplicateListing,
  fetchMyListingBySlug,
  toggleListingStatus,
  updateListingWithSessions,
} from '../../src/services/hostListingsService';
import {
  fetchListingsBySlugs,
  fetchPublishedListingBySlug,
} from '../../src/services/listingsService';

describe('T21 (#195): multi-categories, 0-photo drafts, one-way publish lifecycle, and duplicateListing', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const suffix = uniqueSuffix();

  let host: TestUserContext;
  let admin: TestUserContext;

  beforeAll(async () => {
    host = await registry.createUser({
      label: 't21-host',
      displayName: 'T21 Host',
    });
    admin = await registry.createUser({
      label: 't21-admin',
      displayName: 'T21 Admin',
      isAdmin: true,
    });
    await createStudio(host, { approvedBy: admin });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('persists 0-photo, 0-session Drafts and keeps images empty on reload', async () => {
    const slug = `t21-${suffix}-bare-draft`;
    const created = await createListingWithSessions(
      {
        ownerId: host.id,
        slug,
        title: 'Bare Draft Workshop',
        categories: [],
        customCategories: [],
        neighborhood: 'Ari',
        meetingPoint: 'Ari',
        price: 0,
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'free_24h',
        images: [],
        about: { intro: '', steps: [], included: [], goodToKnow: [] },
        status: 'paused',
      },
      { client: host.client },
    );
    expect(created.error).toBeNull();
    expect(created.listing?.status).toBe('paused');
    expect(created.listing?.images).toEqual([]);
    expect(created.listing?.about.intro).toBe('');
    expect(created.listing?.sessions).toEqual([]);

    const fetched = await fetchMyListingBySlug(slug, { client: host.client });
    expect(fetched.error).toBeNull();
    expect(fetched.listing?.images).toEqual([]);
    expect(fetched.listing?.about.intro).toBe('');
  });

  it('writes categories, custom_categories, google_maps_url, and highlights, exposes them via public_listings, blocks published -> paused, and duplicates into a 0-session Draft', async () => {
    const slug = `t21-${suffix}-multi`;
    const sessionRange = futureSessionRange(5, 3, 2);

    const published = await createListingWithSessions(
      {
        ownerId: host.id,
        slug,
        title: 'Stoneware & Matcha',
        categories: ['Craft', 'Food'],
        customCategories: ['Wheel Throwing', 'Matcha'],
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4 North',
        googleMapsUrl: 'https://maps.app.goo.gl/t21test',
        highlights: ['All materials included', 'Drinks & snacks'],
        price: 950,
        youthAllowed: true,
        youthPrice: 950,
        youthNote: 'Ages 8–14',
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'free_24h',
        images: [
          { url: 'https://example.com/t21-cover.jpg', alt: 'Stoneware cover' },
        ],
        about: {
          intro: 'Line 1\nLine 2 🎨',
          steps: [],
          included: [],
          takeHome: '1 glazed cup',
          goodToKnow: [],
        },
        promptPayQr: {
          qrImageUrl: 'https://example.com/t21-qr.png',
          accountName: 'Ari Clay',
        },
        status: 'published',
        sessions: [{ ...sessionRange, capacity: 8 }],
      },
      { client: host.client },
    );

    expect(published.error).toBeNull();
    expect(published.listing?.category).toBe('Craft');
    expect(published.listing?.categories).toEqual(['Craft', 'Food']);
    expect(published.listing?.customCategories).toEqual([
      'Wheel Throwing',
      'Matcha',
    ]);
    expect(published.listing?.googleMapsUrl).toBe(
      'https://maps.app.goo.gl/t21test',
    );
    expect(published.listing?.highlights).toEqual([
      'All materials included',
      'Drinks & snacks',
    ]);
    expect(published.listing?.youthPrice).toBe(950);

    const publicCard = await fetchListingsBySlugs([slug], anonClient);
    expect(publicCard.error).toBeNull();
    expect(publicCard.listings[0]?.categories).toEqual(['Craft', 'Food']);
    expect(publicCard.listings[0]?.customCategories).toEqual([
      'Wheel Throwing',
      'Matcha',
    ]);

    const publicDetail = await fetchPublishedListingBySlug(slug, anonClient);
    expect(publicDetail.error).toBeNull();
    expect(publicDetail.listing?.categories).toEqual(['Craft', 'Food']);
    expect(publicDetail.listing?.about.intro).toBe('Line 1\nLine 2 🎨');

    // One-way lifecycle: block reverting published -> paused
    const toggleBack = await toggleListingStatus(
      published.listing!.id!,
      'paused',
      { client: host.client },
    );
    expect(toggleBack.listing).toBeNull();
    expect(toggleBack.error).toMatch(/cannot be reverted to Draft/i);

    const updateBack = await updateListingWithSessions(
      published.listing!.id!,
      {
        ownerId: host.id,
        title: 'Stoneware & Matcha',
        categories: ['Craft', 'Food'],
        customCategories: ['Wheel Throwing', 'Matcha'],
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4 North',
        price: 950,
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'free_24h',
        images: [
          { url: 'https://example.com/t21-cover.jpg', alt: 'Stoneware cover' },
        ],
        about: {
          intro: 'Line 1\nLine 2 🎨',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: { qrImageUrl: 'https://example.com/t21-qr.png' },
        status: 'paused',
        sessions: [{ ...sessionRange, capacity: 8 }],
      },
      { client: host.client },
    );
    expect(updateBack.listing).toBeNull();
    expect(updateBack.error).toMatch(/cannot be reverted to Draft/i);

    // 1-tap Duplicate into a 0-session Draft
    const duplicated = await duplicateListing(published.listing!.id!, {
      client: host.client,
    });
    expect(duplicated.error).toBeNull();
    expect(duplicated.listing).not.toBeNull();
    expect(duplicated.listing?.id).not.toBe(published.listing?.id);
    expect(duplicated.listing?.slug).not.toBe(slug);
    expect(duplicated.listing?.title).toBe('Stoneware & Matcha (Copy)');
    expect(duplicated.listing?.status).toBe('paused');
    expect(duplicated.listing?.sessions).toEqual([]);
    expect(duplicated.listing?.categories).toEqual(['Craft', 'Food']);
    expect(duplicated.listing?.customCategories).toEqual([
      'Wheel Throwing',
      'Matcha',
    ]);
    expect(duplicated.listing?.googleMapsUrl).toBe(
      'https://maps.app.goo.gl/t21test',
    );
    expect(duplicated.listing?.highlights).toEqual([
      'All materials included',
      'Drinks & snacks',
    ]);
    expect(duplicated.listing?.promptPayQr?.qrImageUrl).toBe(
      'https://example.com/t21-qr.png',
    );
  });
});
