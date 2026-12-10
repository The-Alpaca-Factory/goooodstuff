import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createMockEmailTransport } from '../../src/lib/emailTransport';
import {
  approveStudio,
  fetchMyStudio,
  listStudioApplications,
  rejectStudio,
  submitHostApplication,
  submitStudioVerification,
  updateStudioProfile,
} from '../../src/services/studioService';

describe('T3 (#41): Host Onboarding, Studio Verification Service & /admin RLS Queue', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const mockEmail = createMockEmailTransport();
  const adminNotificationEmail = 'ops-admin@goooodstuff.test';

  let hostA: TestUserContext;
  let hostB: TestUserContext;
  let guestUser: TestUserContext;
  let adminUser: TestUserContext;

  let hostAStudioId = '';
  let hostBStudioId = '';

  beforeAll(async () => {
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
    adminUser = await registry.createUser({
      label: 't3-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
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
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('creates a new Studio as unverified via submitHostApplication and transitions to pending with verification_link', async () => {
    mockEmail.clear();

    const beforeRes = await fetchMyStudio({ client: hostA.client });
    expect(beforeRes.error).toBeNull();
    expect(beforeRes.studio).toBeNull();

    const submitRes = await submitHostApplication(
      {
        name: 'Ari Clay Collective · สตูดิโอดินเผา',
        bio: 'Small-group stoneware wheel-throwing in a sunlit Ari shophouse.',
        primaryNeighborhood: 'Ari',
        teachingCategories: ['Craft'],
        customCategories: ['Wheel Throwing', 'Glazing'],
      },
      {
        client: hostA.client,
        emailTransport: mockEmail.transport,
        adminEmail: adminNotificationEmail,
      },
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

    hostAStudioId = submitRes.studio!.id;

    // Onboarding does not auto-apply for verification or send an admin email
    expect(mockEmail.sentMessages).toHaveLength(0);

    // Host A can fetch their own unverified Studio
    const myStudioRes = await fetchMyStudio({ client: hostA.client });
    expect(myStudioRes.error).toBeNull();
    expect(myStudioRes.studio?.id).toBe(hostAStudioId);
    expect(myStudioRes.studio?.verification_status).toBe('unverified');

    // Admin queue excludes unverified Studios
    const beforeSubmitQueue = await listStudioApplications(undefined, {
      client: adminUser.client,
    });
    expect(beforeSubmitQueue.error).toBeNull();
    expect(
      beforeSubmitQueue.applications.some((app) => app.id === hostAStudioId),
    ).toBe(false);

    // Invalid verification link is rejected before touching DB
    const invalidVerifyRes = await submitStudioVerification(
      { verificationLink: 'javascript:alert(1)' },
      {
        client: hostA.client,
        emailTransport: mockEmail.transport,
        adminEmail: adminNotificationEmail,
      },
    );
    expect(invalidVerifyRes.error).toMatch(/http:\/\//i);
    expect(invalidVerifyRes.studio).toBeNull();
    expect(mockEmail.sentMessages).toHaveLength(0);

    // Host A submits verification via submitStudioVerification -> 'pending' + host_applied notification
    const verifyResA = await submitStudioVerification(
      {
        verificationLink: 'https://instagram.com/ariclaycollective',
        verificationNote: 'Open Sat-Sun near BTS Ari',
        contact: '089-111-2233 / @ploy_clay',
      },
      {
        client: hostA.client,
        emailTransport: mockEmail.transport,
        adminEmail: adminNotificationEmail,
      },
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

    // Also create Host B's Studio (unverified) and confirm admin queue excludes it until submitted
    const submitB = await submitHostApplication(
      {
        name: 'Thonglor Matcha Lab',
        bio: 'Whisking ceremonial matcha.',
        primaryNeighborhood: 'Thonglor',
        teachingCategories: ['Food'],
        customCategories: ['Matcha'],
      },
      {
        client: hostB.client,
        emailTransport: mockEmail.transport,
        adminEmail: adminNotificationEmail,
      },
    );

    expect(submitB.error).toBeNull();
    expect(submitB.studio?.verification_status).toBe('unverified');
    hostBStudioId = submitB.studio!.id;

    const midQueue = await listStudioApplications(undefined, {
      client: adminUser.client,
    });
    expect(midQueue.error).toBeNull();
    expect(midQueue.applications.some((app) => app.id === hostAStudioId)).toBe(
      true,
    );
    expect(midQueue.applications.some((app) => app.id === hostBStudioId)).toBe(
      false,
    );
    expect(
      midQueue.applications.every(
        (app) => app.verification_status !== 'unverified',
      ),
    ).toBe(true);

    mockEmail.clear();
    const verifyResB = await submitStudioVerification(
      {
        verificationLink: 'https://instagram.com/thonglormatchalab',
      },
      {
        client: hostB.client,
        emailTransport: mockEmail.transport,
        adminEmail: adminNotificationEmail,
      },
    );
    expect(verifyResB.error).toBeNull();
    expect(verifyResB.studio?.verification_status).toBe('pending');
    expect(verifyResB.notification).toEqual({ sent: true, mode: 'mock' });
    expect(mockEmail.sentMessages).toHaveLength(1);
  });

  it('blocks non-admin Users from listing other pending Studios and from calling approveStudio or rejectStudio', async () => {
    mockEmail.clear();

    // Non-admin cannot list studio applications via studioService
    const guestListRes = await listStudioApplications('pending', {
      client: guestUser.client,
    });
    expect(guestListRes.error).toMatch(/forbidden/i);
    expect(guestListRes.applications).toEqual([]);

    // Direct Postgres query also enforces RLS (guestUser sees 0 pending studios)
    const { data: directPending, error: directPendingError } =
      await guestUser.client
        .from('studios')
        .select('id, name')
        .in('id', [hostAStudioId, hostBStudioId]);
    expect(directPendingError).toBeNull();
    expect(directPending).toEqual([]);

    // Non-admin (guestUser) cannot approve Host A's Studio
    const guestApproveRes = await approveStudio(hostAStudioId, {
      client: guestUser.client,
      emailTransport: mockEmail.transport,
    });
    expect(guestApproveRes.error).not.toBeNull();
    expect(guestApproveRes.studio).toBeNull();

    // Non-admin (guestUser) cannot reject Host A's Studio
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

    // Host A cannot self-approve their own Studio (blocked by Postgres trigger)
    const selfApproveRes = await approveStudio(hostAStudioId, {
      client: hostA.client,
      emailTransport: mockEmail.transport,
    });
    expect(selfApproveRes.error).toMatch(/forbidden|only platform admins/i);
    expect(selfApproveRes.studio).toBeNull();

    // No approval/rejection emails should have been sent
    expect(mockEmail.sentMessages).toHaveLength(0);

    // Confirm Host A's Studio is still pending in Postgres
    const verifyPending = await fetchMyStudio({ client: hostA.client });
    expect(verifyPending.studio?.verification_status).toBe('pending');
    expect(verifyPending.studio?.verified_at).toBeNull();
  });

  it('allows an Admin to list pending Studios with owner details and approve a Studio with host approval email', async () => {
    mockEmail.clear();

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

    // Admin approves Host A's Studio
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

    // Updating an approved Studio's profile preserves 'approved' status and sends no email
    mockEmail.clear();
    const emptyNameUpdate = await updateStudioProfile(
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

    const profileUpdateRes = await updateStudioProfile(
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

  it('requires a non-empty rejection note, rejects a Studio with host email, supports Host detail updates, and allows Admin reconsideration', async () => {
    mockEmail.clear();

    // Empty rejection note is rejected cleanly before hitting DB
    const emptyNoteRes = await rejectStudio(hostBStudioId, '   ', {
      client: adminUser.client,
      emailTransport: mockEmail.transport,
    });
    expect(emptyNoteRes.error).toMatch(/rejection note is required/i);
    expect(emptyNoteRes.studio).toBeNull();
    expect(mockEmail.sentMessages).toHaveLength(0);

    // Admin rejects Host B's Studio with an explanatory note
    const note =
      'Please expand your studio bio and include your exact Bangkok Soi or BTS landmark.';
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

    // Host B sees their rejection_note via fetchMyStudio
    const myRejected = await fetchMyStudio({ client: hostB.client });
    expect(myRejected.studio?.verification_status).toBe('rejected');
    expect(myRejected.studio?.rejection_note).toBe(note);

    // Host B updates their Studio details via submitHostApplication without sending verification email
    mockEmail.clear();
    const updateRes = await submitHostApplication(
      {
        name: 'Thonglor Matcha Atelier',
        bio: 'Intimate 6-seat ceremonial Uji matcha & wagashi workshop, 5 min walk from BTS Thong Lo (Soi 13).',
        primaryNeighborhood: 'Thonglor',
        teachingCategories: ['Food', 'Culture'],
        customCategories: ['Ceremonial Matcha'],
      },
      {
        client: hostB.client,
        emailTransport: mockEmail.transport,
        adminEmail: adminNotificationEmail,
      },
    );

    expect(updateRes.error).toBeNull();
    expect(updateRes.isUpdate).toBe(true);
    expect(updateRes.studio?.name).toBe('Thonglor Matcha Atelier');
    expect(updateRes.studio?.bio).toContain('BTS Thong Lo');
    expect(updateRes.notification).toEqual({ sent: false, mode: 'skipped' });
    expect(mockEmail.sentMessages).toHaveLength(0);

    // Admin sees Host B in rejected filter, then Host B resubmits via submitStudioVerification and Admin approves
    const rejectedList = await listStudioApplications('rejected', {
      client: adminUser.client,
    });
    expect(rejectedList.error).toBeNull();
    expect(rejectedList.applications.some((s) => s.id === hostBStudioId)).toBe(
      true,
    );

    mockEmail.clear();
    const resubmitB = await submitStudioVerification(
      {
        verificationLink: 'https://instagram.com/thonglormatcha_atelier',
        verificationNote: 'Updated bio and landmark near BTS Thong Lo',
      },
      {
        client: hostB.client,
        emailTransport: mockEmail.transport,
        adminEmail: adminNotificationEmail,
      },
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

    mockEmail.clear();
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
  it('returns private Host Verification fields only to the Studio owner and admins via get_studio_private_fields', async () => {
    const args = { p_studio_ids: [hostAStudioId] };

    const owner = await hostA.client.rpc('get_studio_private_fields', args);
    expect(owner.error).toBeNull();
    expect(owner.data).toHaveLength(1);
    expect(owner.data?.[0]).toMatchObject({ studio_id: hostAStudioId });
    expect(owner.data?.[0].verification_link).toMatch(/^https?:\/\//);

    const admin = await adminUser.client.rpc('get_studio_private_fields', args);
    expect(admin.error).toBeNull();
    expect(admin.data).toHaveLength(1);

    for (const other of [hostB, guestUser]) {
      const res = await other.client.rpc('get_studio_private_fields', args);
      expect(res.error).toBeNull();
      expect(res.data).toEqual([]);
    }

    const anon = await createAnonClient().rpc(
      'get_studio_private_fields',
      args,
    );
    expect(anon.error).not.toBeNull();
  });
});
