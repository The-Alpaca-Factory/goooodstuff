import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createListing, createStudio } from './helpers/fixtures';

describe('Listing Video (#550)', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);

  let hostUser: TestUserContext;
  let guestUser: TestUserContext;
  let studioId = '';
  let listingId = '';

  const setVideo = (video: unknown) =>
    hostUser.client.from('listings').update({ video }).eq('id', listingId);

  beforeAll(async () => {
    [hostUser, guestUser] = await Promise.all([
      registry.createUser({ label: 'video-host', displayName: 'Video Host' }),
      registry.createUser({ label: 'video-guest' }),
    ]);
    studioId = await createStudio(hostUser);
    const listing = await createListing(hostUser.client, studioId, {
      title: 'Ari Wheel Throwing',
      tagline: 'Throw your first bowl on the wheel.',
      category: 'Craft',
      neighborhood: 'Ari',
      meeting_point: 'Ari Soi 4',
      max_group_size: 6,
      price: 0,
      status: 'published',
    });
    listingId = listing.id;
  });

  afterAll(async () => {
    if (studioId) {
      await adminClient.from('listings').delete().eq('studio_id', studioId);
      await adminClient.from('studios').delete().eq('id', studioId);
    }
    await registry.cleanupAll();
  });

  it('gives a new Listing no video', async () => {
    const fresh = await createListing(hostUser.client, studioId, {
      title: 'Ari Glaze Night',
      tagline: 'Glaze the bowls you threw last week.',
      category: 'Craft',
      neighborhood: 'Ari',
      meeting_point: 'Ari Soi 4',
      max_group_size: 6,
      price: 0,
      status: 'paused',
    });
    const { data } = await adminClient
      .from('listings')
      .select('video')
      .eq('id', fresh.id)
      .single();
    expect(data!.video).toBeNull();
  });

  it.each([
    { platform: 'tiktok', id: '7312345678901234567' },
    { platform: 'instagram', id: 'C9xYz12AbCd' },
  ])(
    'lets the Host save a $platform video that a Guest can read',
    async (video) => {
      const { error } = await setVideo(video);
      expect(error).toBeNull();
      const { data } = await guestUser.client
        .from('listings')
        .select('video')
        .eq('id', listingId)
        .single();
      expect(data!.video).toEqual(video);
    },
  );

  it.each([
    ['an unknown platform', { platform: 'youtube', id: 'dQw4w9WgXcQ' }],
    ['a TikTok ID that is not digits', { platform: 'tiktok', id: 'abc123' }],
    [
      'an Instagram code with a slash',
      { platform: 'instagram', id: 'C9x/../a' },
    ],
    ['a raw link', 'https://www.tiktok.com/@a/video/7312345678901234567'],
    [
      'an extra key',
      { platform: 'tiktok', id: '7312345678901234567', url: 'javascript:x' },
    ],
  ])('refuses %s', async (_label, video) => {
    const { error } = await setVideo(video);
    expect(error?.code).toBe('23514');
  });

  it('lets the Host remove the video', async () => {
    const { error } = await setVideo(null);
    expect(error).toBeNull();
  });
});
