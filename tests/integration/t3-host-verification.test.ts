import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createStudio } from './helpers/fixtures';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import {
  approveStudio,
  fetchMyStudio,
  listStudioApplications,
  rejectStudio,
  saveStudioDefaultLocation,
  submitHostApplication,
  submitStudioVerification,
  updateStudioProfile,
} from '../../src/services/studioService';

describe('T3 (#41): Host Onboarding, Studio Verification Service & /admin RLS Queue', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const mockEmail = createMockEmailTransport();
  const adminNotificationEmail = 'ops-admin@goooodstuff.test';
  const HOST_A_STUDIO = {
    name: 'Ari Clay Collective · สตูดิโอดินเผา',
    bio: 'Small-group stoneware wheel-throwing in a sunlit Ari shophouse.',
    custom_categories: ['Wheel Throwing', 'Glazing'],
  };
  const HOST_B_STUDIO = {
    name: 'Thonglor Matcha Lab',
    bio: 'Whisking ceremonial matcha.',
    primary_neighborhood: 'Thonglor',
    teaching_categories: ['Food'],
    custom_categories: ['Matcha'],
  };

  let hostA: TestUserContext;
  let hostB: TestUserContext;
  let guestUser: TestUserContext;
  let adminUser: TestUserContext;

  beforeAll(async () => {
    adminUser = await registry.createUser({
      label: 't3-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });
  });

  // Studio state, profiles and the mock mailbox change per test, so Hosts and the mailbox are fresh.
  beforeEach(async () => {
    hostA = await registry.createUser({
      label: 't3-host-a',
      displayName: 'Ploy Ari',
    });
    hostB = await registry.createUser({
      label: 't3-host-b',
      displayName: 'Nok Thonglor',
    });
    guestUser = await registry.createUser({
      label: 't3-guest',
      displayName: 'Mint Guest',
    });

    // Save Thai phone / LINE contact on Host profiles so admin queue join can verify them
    await hostA.client
      .from('profiles')
      .update({
        contact_phone_or_line: '089-111-2233 / @ploy_clay',
        onboarding_completed: true,
      })
      .eq('id', hostA.id);

    await hostB.client
      .from('profiles')
      .update({
        contact_phone_or_line: '@nok_matcha_bkk',
        onboarding_completed: true,
      })
      .eq('id', hostB.id);

    mockEmail.clear();
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  const hostDeps = (host: TestUserContext) => ({
    client: host.client,
    emailTransport: mockEmail.transport,
    adminEmail: adminNotificationEmail,
  });

  async function submitDirectly(host: TestUserContext, studioId: string) {
    const { error } = await host.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: 'https://instagram.com/ariclaycollective',
      })
      .eq('id', studioId);
    if (error) throw new Error(`Setup submit failed: ${error.message}`);
  }

  async function createPendingStudio(
    host: TestUserContext,
    overrides: Record<string, unknown>,
  ) {
    const studioId = await createStudio(host, { overrides });
    await submitDirectly(host, studioId);
    return studioId;
  }

  async function createRejectedStudio(
    host: TestUserContext,
    overrides: Record<string, unknown>,
    note: string,
  ) {
    const studioId = await createPendingStudio(host, overrides);
    const { error } = await adminUser.client
      .from('studios')
      .update({ verification_status: 'rejected', rejection_note: note })
      .eq('id', studioId);
    if (error) throw new Error(`Setup reject failed: ${error.message}`);
    return studioId;
  }

  describe('onboarding and verification submit', () => {
    it('has no Studio before the Host applies', async () => {
      const beforeRes = await fetchMyStudio({ client: hostA.client });
      expect(beforeRes.error).toBeNull();
      expect(beforeRes.studio).toBeNull();
    });

    it('creates a new Studio as unverified via submitHostApplication without sending email', async () => {
      const submitRes = await submitHostApplication(
        hostA.id,
        {
          name: 'Ari Clay Collective · สตูดิโอดินเผา',
          bio: 'Small-group stoneware wheel-throwing in a sunlit Ari shophouse.',
          primaryNeighborhood: 'Ari',
          teachingCategories: ['Craft'],
          customCategories: ['Wheel Throwing', 'Glazing'],
        },
        hostDeps(hostA),
      );

      expect(submitRes.error).toBeNull();
      expect(submitRes.isUpdate).toBe(false);
      expect(submitRes.studio).not.toBeNull();
      expect(submitRes.studio).toMatchObject({
        owner_id: hostA.id,
        name: 'Ari Clay Collective · สตูดิโอดินเผา',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        custom_categories: ['Wheel Throwing', 'Glazing'],
        verification_status: 'unverified',
        rejection_note: null,
        verified_at: null,
      });
      expect(submitRes.notification).toEqual({ sent: false, mode: 'skipped' });

      // Onboarding does not auto-apply for verification or send an admin email
      expect(mockEmail.sentMessages).toHaveLength(0);

      // Host A can fetch their own unverified Studio
      const myStudioRes = await fetchMyStudio({ client: hostA.client });
      expect(myStudioRes.error).toBeNull();
      expect(myStudioRes.studio?.id).toBe(submitRes.studio!.id);
      expect(myStudioRes.studio?.verification_status).toBe('unverified');
    });

    it('keeps unverified Studios out of the admin queue', async () => {
      const studioId = await createStudio(hostA);
      const queue = await listStudioApplications(undefined, {
        client: adminUser.client,
      });
      expect(queue.error).toBeNull();
      expect(queue.applications.some((app) => app.id === studioId)).toBe(false);
    });

    it('rejects an invalid verification link before touching the DB', async () => {
      await createStudio(hostA);
      const invalidVerifyRes = await submitStudioVerification(
        hostA.id,
        { verificationLink: 'javascript:alert(1)' },
        hostDeps(hostA),
      );
      expect(invalidVerifyRes.error).toMatch(/http:\/\//i);
      expect(invalidVerifyRes.studio).toBeNull();
      expect(mockEmail.sentMessages).toHaveLength(0);
    });

    it("moves a Studio to pending via submitStudioVerification and emails the admin a 'host_applied' alert", async () => {
      const hostAStudioId = await createStudio(hostA, {
        overrides: HOST_A_STUDIO,
      });
      const verifyResA = await submitStudioVerification(
        hostA.id,
        {
          verificationLink: 'https://instagram.com/ariclaycollective',
          verificationNote: 'Open Sat-Sun near BTS Ari',
          contact: '089-111-2233 / @ploy_clay',
        },
        hostDeps(hostA),
      );
      expect(verifyResA.error).toBeNull();
      expect(verifyResA.studio).toMatchObject({
        id: hostAStudioId,
        verification_status: 'pending',
        verification_link: 'https://instagram.com/ariclaycollective',
        verification_note: 'Open Sat-Sun near BTS Ari',
      });
      expect(verifyResA.notification).toEqual({ sent: true, mode: 'mock' });
      expect(mockEmail.sentMessages).toHaveLength(1);
      const adminAlert = mockEmail.sentMessages[0];
      expect(adminAlert.to).toBe(adminNotificationEmail);
      expect(adminAlert.subject).toContain('New Host Verification');
      expect(adminAlert.subject).toContain('Ari Clay Collective');
      expect(adminAlert.html).toContain('Ploy Ari');
      expect(adminAlert.tags).toContainEqual({
        name: 'event',
        value: 'host_applied',
      });
    });

    it('lists only submitted Studios in the admin queue', async () => {
      const hostAStudioId = await createPendingStudio(hostA, HOST_A_STUDIO);
      const hostBStudioId = await createStudio(hostB, {
        overrides: HOST_B_STUDIO,
      });

      const midQueue = await listStudioApplications(undefined, {
        client: adminUser.client,
      });
      expect(midQueue.error).toBeNull();
      expect(
        midQueue.applications.some((app) => app.id === hostAStudioId),
      ).toBe(true);
      expect(
        midQueue.applications.some((app) => app.id === hostBStudioId),
      ).toBe(false);
      expect(
        midQueue.applications.every(
          (app) => app.verification_status !== 'unverified',
        ),
      ).toBe(true);
    });

    it('creates an unverified Studio for a second Host and moves it to pending with an admin alert', async () => {
      const submitB = await submitHostApplication(
        hostB.id,
        {
          name: 'Thonglor Matcha Lab',
          bio: 'Whisking ceremonial matcha.',
          primaryNeighborhood: 'Thonglor',
          teachingCategories: ['Food'],
          customCategories: ['Matcha'],
        },
        hostDeps(hostB),
      );
      expect(submitB.error).toBeNull();
      expect(submitB.studio?.verification_status).toBe('unverified');

      mockEmail.clear();
      const verifyResB = await submitStudioVerification(
        hostB.id,
        { verificationLink: 'https://instagram.com/thonglormatchalab' },
        hostDeps(hostB),
      );
      expect(verifyResB.error).toBeNull();
      expect(verifyResB.studio?.verification_status).toBe('pending');
      expect(verifyResB.notification).toEqual({ sent: true, mode: 'mock' });
      expect(mockEmail.sentMessages).toHaveLength(1);
    });
  });

  describe('non-admin Users', () => {
    let hostAStudioId = '';
    let hostBStudioId = '';

    beforeEach(async () => {
      hostAStudioId = await createPendingStudio(hostA, HOST_A_STUDIO);
      hostBStudioId = await createPendingStudio(hostB, HOST_B_STUDIO);
    });

    it('cannot list studio applications via studioService', async () => {
      const guestListRes = await listStudioApplications('pending', {
        client: guestUser.client,
      });
      expect(guestListRes.error).toMatch(/forbidden/i);
      expect(guestListRes.applications).toEqual([]);
    });

    it('see no pending Studios through a direct Postgres query (RLS)', async () => {
      const { data: directPending, error: directPendingError } =
        await guestUser.client
          .from('studios')
          .select('id, name')
          .in('id', [hostAStudioId, hostBStudioId]);
      expect(directPendingError).toBeNull();
      expect(directPending).toEqual([]);
    });

    it('cannot approve a Studio', async () => {
      const guestApproveRes = await approveStudio(hostAStudioId, {
        client: guestUser.client,
        emailTransport: mockEmail.transport,
      });
      expect(guestApproveRes.error).not.toBeNull();
      expect(guestApproveRes.studio).toBeNull();
      expect(mockEmail.sentMessages).toHaveLength(0);
    });

    it('cannot reject a Studio', async () => {
      const guestRejectRes = await rejectStudio(
        hostAStudioId,
        'Unauthorized reject attempt',
        {
          client: guestUser.client,
          emailTransport: mockEmail.transport,
        },
      );
      expect(guestRejectRes.error).not.toBeNull();
      expect(guestRejectRes.studio).toBeNull();
      expect(mockEmail.sentMessages).toHaveLength(0);
    });

    it('cannot self-approve their own Studio (blocked by Postgres trigger)', async () => {
      const selfApproveRes = await approveStudio(hostAStudioId, {
        client: hostA.client,
        emailTransport: mockEmail.transport,
      });
      expect(selfApproveRes.error).toMatch(/forbidden|only platform admins/i);
      expect(selfApproveRes.studio).toBeNull();
      expect(mockEmail.sentMessages).toHaveLength(0);
    });

    it('leave the Studio pending after the blocked attempts', async () => {
      await approveStudio(hostAStudioId, {
        client: guestUser.client,
        emailTransport: mockEmail.transport,
      });
      await rejectStudio(hostAStudioId, 'Unauthorized reject attempt', {
        client: guestUser.client,
        emailTransport: mockEmail.transport,
      });
      await approveStudio(hostAStudioId, {
        client: hostA.client,
        emailTransport: mockEmail.transport,
      });

      const verifyPending = await fetchMyStudio({ client: hostA.client });
      expect(verifyPending.studio?.verification_status).toBe('pending');
      expect(verifyPending.studio?.verified_at).toBeNull();
    });
  });

  describe('Admin approval', () => {
    it('lists pending Studios with owner details', async () => {
      const hostAStudioId = await createPendingStudio(hostA, HOST_A_STUDIO);
      const hostBStudioId = await createPendingStudio(hostB, HOST_B_STUDIO);

      const pendingRes = await listStudioApplications('pending', {
        client: adminUser.client,
      });
      expect(pendingRes.error).toBeNull();

      const hostAEntry = pendingRes.applications.find(
        (app) => app.id === hostAStudioId,
      );
      const hostBEntry = pendingRes.applications.find(
        (app) => app.id === hostBStudioId,
      );

      expect(hostAEntry).toBeDefined();
      expect(hostAEntry?.owner).toMatchObject({
        id: hostA.id,
        display_name: 'Ploy Ari',
        email: hostA.email,
        contact_phone_or_line: '089-111-2233 / @ploy_clay',
      });
      expect(typeof hostAEntry?.draftListingCount).toBe('number');
      expect(hostBEntry).toBeDefined();
    });

    it('approves a Studio and sends the host approval email', async () => {
      const hostAStudioId = await createPendingStudio(hostA, HOST_A_STUDIO);

      const approveRes = await approveStudio(hostAStudioId, {
        client: adminUser.client,
        emailTransport: mockEmail.transport,
      });

      expect(approveRes.error).toBeNull();
      expect(approveRes.studio).not.toBeNull();
      expect(approveRes.studio?.verification_status).toBe('approved');
      expect(approveRes.studio?.verified_at).toBeTruthy();
      expect(approveRes.studio?.rejection_note).toBeNull();
      expect(approveRes.notification).toEqual({ sent: true, mode: 'mock' });

      // Host approval email sent to Host A via mocked emailTransport
      expect(mockEmail.sentMessages).toHaveLength(1);
      const approvalEmail = mockEmail.sentMessages[0];
      expect(approvalEmail.to).toBe(hostA.email);
      expect(approvalEmail.subject).toContain('Ari Clay Collective');
      expect(approvalEmail.tags).toContainEqual({
        name: 'event',
        value: 'host_approved',
      });

      // Confirm persisted state via fetchMyStudio
      const hostAStudio = await fetchMyStudio({ client: hostA.client });
      expect(hostAStudio.studio?.verification_status).toBe('approved');
      expect(hostAStudio.studio?.verified_at).toBeTruthy();
    });

    it('rejects an empty Studio name when updating an approved Studio profile', async () => {
      await createStudio(hostA, { approvedBy: adminUser });
      const emptyNameUpdate = await updateStudioProfile(
        hostA.id,
        {
          name: '   ',
          bio: 'Updated bio',
          primaryNeighborhood: 'Ari',
          teachingCategories: ['Craft'],
        },
        { client: hostA.client },
      );
      expect(emptyNameUpdate.studio).toBeNull();
      expect(emptyNameUpdate.error).toMatch(/studio name is required/i);
    });

    it("preserves 'approved' status and sends no email when updating an approved Studio profile", async () => {
      const hostAStudioId = await createStudio(hostA, {
        approvedBy: adminUser,
      });
      const hostAStudio = await fetchMyStudio({ client: hostA.client });

      const profileUpdateRes = await updateStudioProfile(
        hostA.id,
        {
          name: 'Ari Clay Collective · Studio',
          bio: 'Sunlit stoneware studio near BTS Ari Exit 3.',
          primaryNeighborhood: 'Saphan Khwai',
          teachingCategories: ['Craft', 'Culture'],
          customCategories: ['Wheel Throwing', 'Ceramic Glazing'],
        },
        {
          client: hostA.client,
          emailTransport: mockEmail.transport,
        },
      );
      expect(profileUpdateRes.error).toBeNull();
      expect(profileUpdateRes.studio).toMatchObject({
        id: hostAStudioId,
        name: 'Ari Clay Collective · Studio',
        bio: 'Sunlit stoneware studio near BTS Ari Exit 3.',
        primary_neighborhood: 'Saphan Khwai',
        teaching_categories: ['Craft', 'Culture'],
        custom_categories: ['Wheel Throwing', 'Ceramic Glazing'],
        verification_status: 'approved',
        verified_at: hostAStudio.studio?.verified_at,
      });
      expect(mockEmail.sentMessages).toHaveLength(0);
    });
  });

  describe('Default location from a Listing save', () => {
    const maps = 'https://maps.app.goo.gl/from-the-listing';
    const read = async (studioId: string) =>
      (
        await adminClient
          .from('studios')
          .select('bio, default_google_maps_url, default_meeting_note')
          .eq('id', studioId)
          .single()
      ).data;

    it('fills the empty link and note, and replaces neither later', async () => {
      const studioId = await createStudio(hostA, {
        overrides: { bio: 'Kept bio', host_contact: '@ari_clay' },
      });
      const first = await saveStudioDefaultLocation(
        hostA.id,
        { googleMapsUrl: maps, meetingNote: 'Ring the bell' },
        { client: hostA.client },
      );
      expect(first.error).toBeNull();
      expect(first.studio).toMatchObject({
        id: studioId,
        default_google_maps_url: maps,
        default_meeting_note: 'Ring the bell',
        host_contact: '@ari_clay',
      });
      await saveStudioDefaultLocation(
        hostA.id,
        { googleMapsUrl: `${maps}-2`, meetingNote: 'Other note' },
        { client: hostA.client },
      );
      expect(await read(studioId)).toEqual({
        bio: 'Kept bio',
        default_google_maps_url: maps,
        default_meeting_note: 'Ring the bell',
      });
    });

    it('keeps a note that is there and saves the link', async () => {
      const studioId = await createStudio(hostA, {
        overrides: { default_meeting_note: 'Second floor' },
      });
      await saveStudioDefaultLocation(
        hostA.id,
        { googleMapsUrl: maps, meetingNote: 'Ring the bell' },
        { client: hostA.client },
      );
      expect(await read(studioId)).toMatchObject({
        default_google_maps_url: maps,
        default_meeting_note: 'Second floor',
      });
    });

    // The database refuses a bad link, so a blank one stands in for a value the form reads as unset
    it('replaces the unset value that the form loaded, and only that one', async () => {
      const studioId = await createStudio(hostA, {
        overrides: { default_google_maps_url: ' ' },
      });
      const save = (loadedGoogleMapsUrl: string) =>
        saveStudioDefaultLocation(
          hostA.id,
          { googleMapsUrl: maps, meetingNote: '', loadedGoogleMapsUrl },
          { client: hostA.client },
        );
      expect((await save('  ')).studio).toBeNull();
      expect((await save(' ')).studio?.default_google_maps_url).toBe(maps);
      expect((await read(studioId))?.default_google_maps_url).toBe(maps);
    });

    it('writes nothing for another User, an Admin included', async () => {
      const studioId = await createStudio(hostA);
      const before = await read(studioId);
      for (const other of [hostB, adminUser]) {
        const res = await saveStudioDefaultLocation(
          hostA.id,
          { googleMapsUrl: maps, meetingNote: 'Not mine' },
          { client: other.client },
        );
        expect(res.error).toMatch(/sign in/);
      }
      expect(await read(studioId)).toEqual(before);
    });
  });

  describe('Admin rejection and reconsideration', () => {
    const note =
      'Please expand your studio bio and include your exact Bangkok Soi or BTS landmark.';

    it('rejects an empty rejection note before hitting the DB', async () => {
      const hostBStudioId = await createPendingStudio(hostB, HOST_B_STUDIO);
      const emptyNoteRes = await rejectStudio(hostBStudioId, '   ', {
        client: adminUser.client,
        emailTransport: mockEmail.transport,
      });
      expect(emptyNoteRes.error).toMatch(/rejection note is required/i);
      expect(emptyNoteRes.studio).toBeNull();
      expect(mockEmail.sentMessages).toHaveLength(0);
    });

    it('rejects a Studio with an explanatory note and emails the Host', async () => {
      const hostBStudioId = await createPendingStudio(hostB, HOST_B_STUDIO);
      const rejectRes = await rejectStudio(hostBStudioId, note, {
        client: adminUser.client,
        emailTransport: mockEmail.transport,
      });

      expect(rejectRes.error).toBeNull();
      expect(rejectRes.studio).toMatchObject({
        id: hostBStudioId,
        verification_status: 'rejected',
        rejection_note: note,
        verified_at: null,
      });
      expect(rejectRes.notification).toEqual({ sent: true, mode: 'mock' });

      // Host rejection email sent with the rejection note
      expect(mockEmail.sentMessages).toHaveLength(1);
      const rejectionEmail = mockEmail.sentMessages[0];
      expect(rejectionEmail.to).toBe(hostB.email);
      expect(rejectionEmail.html).toContain(note);
      expect(rejectionEmail.text).toContain(note);
      expect(rejectionEmail.tags).toContainEqual({
        name: 'event',
        value: 'host_rejected',
      });
    });

    it('shows the Host their rejection_note via fetchMyStudio', async () => {
      await createRejectedStudio(hostB, HOST_B_STUDIO, note);
      const myRejected = await fetchMyStudio({ client: hostB.client });
      expect(myRejected.studio?.verification_status).toBe('rejected');
      expect(myRejected.studio?.rejection_note).toBe(note);
    });

    it('lets a rejected Host update Studio details via submitHostApplication without a verification email', async () => {
      await createRejectedStudio(hostB, HOST_B_STUDIO, note);
      const updateRes = await submitHostApplication(
        hostB.id,
        {
          name: 'Thonglor Matcha Atelier',
          bio: 'Intimate 6-seat ceremonial Uji matcha & wagashi workshop, 5 min walk from BTS Thong Lo (Soi 13).',
          primaryNeighborhood: 'Thonglor',
          teachingCategories: ['Food', 'Culture'],
          customCategories: ['Ceremonial Matcha'],
        },
        hostDeps(hostB),
      );

      expect(updateRes.error).toBeNull();
      expect(updateRes.isUpdate).toBe(true);
      expect(updateRes.studio?.name).toBe('Thonglor Matcha Atelier');
      expect(updateRes.studio?.bio).toContain('BTS Thong Lo');
      expect(updateRes.notification).toEqual({ sent: false, mode: 'skipped' });
      expect(mockEmail.sentMessages).toHaveLength(0);
    });

    it('lists a rejected Studio in the admin rejected filter', async () => {
      const hostBStudioId = await createRejectedStudio(
        hostB,
        HOST_B_STUDIO,
        note,
      );
      const rejectedList = await listStudioApplications('rejected', {
        client: adminUser.client,
      });
      expect(rejectedList.error).toBeNull();
      expect(
        rejectedList.applications.some((s) => s.id === hostBStudioId),
      ).toBe(true);
    });

    it('lets a rejected Host resubmit via submitStudioVerification and alerts the admin', async () => {
      const hostBStudioId = await createRejectedStudio(
        hostB,
        HOST_B_STUDIO,
        note,
      );
      const resubmitB = await submitStudioVerification(
        hostB.id,
        {
          verificationLink: 'https://instagram.com/thonglormatcha_atelier',
          verificationNote: 'Updated bio and landmark near BTS Thong Lo',
        },
        hostDeps(hostB),
      );
      expect(resubmitB.error).toBeNull();
      expect(resubmitB.studio).toMatchObject({
        id: hostBStudioId,
        verification_status: 'pending',
        verification_link: 'https://instagram.com/thonglormatcha_atelier',
        verification_note: 'Updated bio and landmark near BTS Thong Lo',
        rejection_note: null,
      });
      expect(resubmitB.notification).toEqual({ sent: true, mode: 'mock' });
      expect(mockEmail.sentMessages).toHaveLength(1);
      expect(mockEmail.sentMessages[0].to).toBe(adminNotificationEmail);
      expect(mockEmail.sentMessages[0].subject).toContain(
        'Updated Host Verification',
      );
      expect(mockEmail.sentMessages[0].tags).toContainEqual({
        name: 'event',
        value: 'host_applied',
      });
    });

    it('lets an Admin approve a resubmitted Studio and emails the Host', async () => {
      const hostBStudioId = await createPendingStudio(hostB, HOST_B_STUDIO);
      const reconsiderRes = await approveStudio(hostBStudioId, {
        client: adminUser.client,
        emailTransport: mockEmail.transport,
      });
      expect(reconsiderRes.error).toBeNull();
      expect(reconsiderRes.studio?.verification_status).toBe('approved');
      expect(reconsiderRes.studio?.rejection_note).toBeNull();
      expect(reconsiderRes.studio?.verified_at).toBeTruthy();
      expect(mockEmail.sentMessages).toHaveLength(1);
      expect(mockEmail.sentMessages[0].to).toBe(hostB.email);
    });
  });

  describe('get_studio_private_fields', () => {
    let hostAStudioId = '';

    beforeEach(async () => {
      hostAStudioId = await createPendingStudio(hostA, HOST_A_STUDIO);
    });

    const args = () => ({ p_studio_ids: [hostAStudioId] });

    it('returns the private fields to the Studio owner', async () => {
      const owner = await hostA.client.rpc('get_studio_private_fields', args());
      expect(owner.error).toBeNull();
      expect(owner.data).toHaveLength(1);
      expect(owner.data?.[0]).toMatchObject({ studio_id: hostAStudioId });
      expect(owner.data?.[0].verification_link).toMatch(/^https?:\/\//);
    });

    it('returns the private fields to an Admin', async () => {
      const admin = await adminUser.client.rpc(
        'get_studio_private_fields',
        args(),
      );
      expect(admin.error).toBeNull();
      expect(admin.data).toHaveLength(1);
    });

    it('returns nothing to another Host', async () => {
      const res = await hostB.client.rpc('get_studio_private_fields', args());
      expect(res.error).toBeNull();
      expect(res.data).toEqual([]);
    });

    it('returns nothing to a Guest', async () => {
      const res = await guestUser.client.rpc(
        'get_studio_private_fields',
        args(),
      );
      expect(res.error).toBeNull();
      expect(res.data).toEqual([]);
    });

    it('errors for anon', async () => {
      const anon = await createAnonClient().rpc(
        'get_studio_private_fields',
        args(),
      );
      expect(anon.error).not.toBeNull();
    });
  });
});
