import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createStudio, studioRow } from './helpers/fixtures';
import { createMockEmailTransport } from '../../src/lib/emailTransport';

async function readPrivateFields(client: SupabaseClient, studioId: string) {
  const { data, error } = await client
    .rpc('get_studio_private_fields', { p_studio_ids: [studioId] })
    .maybeSingle<{
      verification_link: string | null;
      verification_note: string | null;
      rejection_note: string | null;
    }>();
  expect(error).toBeNull();
  return data;
}

describe('T1 (#39): Supabase Auth, Profiles/Studios RLS & Email Transport Seam', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);

  let userA: TestUserContext;
  let userB: TestUserContext;
  let adminUser: TestUserContext;

  // Profile edits and Studio state change per test, so every test gets fresh users.
  beforeEach(async () => {
    userA = await registry.createUser({
      label: 'guest-a',
      displayName: 'Mint Ari',
    });
    userB = await registry.createUser({
      label: 'guest-b',
      displayName: 'Ploy Thonglor',
    });
    adminUser = await registry.createUser({
      label: 'admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  async function submitForVerification(
    owner: TestUserContext,
    studioId: string,
    link: string,
    note?: string,
  ) {
    const { error } = await owner.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: link,
        ...(note ? { verification_note: note } : {}),
      })
      .eq('id', studioId);
    if (error) throw new Error(`Setup submit failed: ${error.message}`);
  }

  async function createPendingStudio(owner: TestUserContext) {
    const studioId = await createStudio(owner, {
      overrides: { name: 'Ari Clay Lab · สตูดิโอดินเผา', bio: 'Clay.' },
    });
    await submitForVerification(
      owner,
      studioId,
      'https://instagram.com/ariclaycollective',
      'Check our workshop feed.',
    );
    return studioId;
  }

  it('auto-creates public.profiles on auth signup with is_admin = false', async () => {
    const { data, error } = await userA.client
      .from('profiles')
      .select('id, display_name, email, is_admin, onboarding_completed')
      .eq('id', userA.id)
      .single();

    expect(error).toBeNull();
    expect(data).toMatchObject({
      id: userA.id,
      display_name: 'Mint Ari',
      email: userA.email,
      is_admin: false,
      onboarding_completed: false,
    });
  });

  it('allows an authenticated User to update and persist their own profile preferences and Thai contact details', async () => {
    const updatePayload = {
      display_name: 'มิ้นท์ อารีย์ (Mint)',
      contact_phone_or_line: '089-123-4567 / @mint_ari',
      interests: ['Craft', 'Food', 'Wellness'],
      custom_categories: ['Tufting', 'มัทฉะ'],
      favorite_neighborhoods: ['Ari', 'Talad Noi', 'อารีย์'],
      onboarding_completed: true,
    };

    const { data: updated, error: updateError } = await userA.client
      .from('profiles')
      .update(updatePayload)
      .eq('id', userA.id)
      .select('*')
      .single();

    expect(updateError).toBeNull();
    expect(updated).toMatchObject(updatePayload);

    // Re-read from Postgres to verify persistence
    const { data: reloaded, error: reloadError } = await userA.client
      .from('profiles')
      .select(
        'display_name, contact_phone_or_line, interests, custom_categories, favorite_neighborhoods, onboarding_completed',
      )
      .eq('id', userA.id)
      .single();

    expect(reloadError).toBeNull();
    expect(reloaded).toEqual(updatePayload);
  });

  it('lets a User save only th or en as their own language', async () => {
    const save = (id: string, language: string) =>
      userA.client
        .from('profiles')
        .update({ language })
        .eq('id', id)
        .select('language');

    expect((await save(userA.id, 'th')).data).toEqual([{ language: 'th' }]);
    expect((await save(userA.id, 'ja')).error?.code).toBe('23514');
    expect((await save(userB.id, 'th')).data).toEqual([]);
  });

  it('blocks anon from reading profiles', async () => {
    const { data: anonRows, error: anonError } = await anonClient
      .from('profiles')
      .select('id, display_name');

    expect(anonError).toBeNull();
    expect(anonRows).toEqual([]);
  });

  it("blocks a User from reading another User's profile", async () => {
    const { data: crossRead, error: crossReadError } = await userA.client
      .from('profiles')
      .select('id, display_name')
      .eq('id', userB.id);

    expect(crossReadError).toBeNull();
    expect(crossRead).toEqual([]);
  });

  it("blocks a User from updating another User's profile", async () => {
    const { data: crossUpdate } = await userA.client
      .from('profiles')
      .update({ display_name: 'Hacked Name' })
      .eq('id', userB.id)
      .select('id, display_name');

    expect(crossUpdate ?? []).toEqual([]);

    // Confirm User B's profile is untouched
    const { data: userBProfile } = await userB.client
      .from('profiles')
      .select('display_name')
      .eq('id', userB.id)
      .single();

    expect(userBProfile?.display_name).toBe('Ploy Thonglor');
  });

  it('blocks authenticated Users from self-escalating is_admin = true', async () => {
    const { error } = await userA.client
      .from('profiles')
      .update({ is_admin: true })
      .eq('id', userA.id);

    expect(error).not.toBeNull();

    const { data: checkProfile } = await userA.client
      .from('profiles')
      .select('is_admin')
      .eq('id', userA.id)
      .single();

    expect(checkProfile?.is_admin).toBe(false);
  });

  it('allows User A to create an unverified Studio', async () => {
    const { data: inserted, error: insertError } = await userA.client
      .from('studios')
      .insert(
        studioRow(userA, {
          name: 'Ari Clay Lab · สตูดิโอดินเผา',
          bio: 'Small-batch wheel-throwing sessions in Ari.',
          custom_categories: ['Ceramics'],
        }),
      )
      .select('id, verification_status, verified_at')
      .single();

    expect(insertError).toBeNull();
    expect(inserted?.verification_status).toBe('unverified');
    expect(inserted?.verified_at).toBeNull();
  });

  it('allows the owner to edit their own Studio name and bio', async () => {
    const studioId = await createStudio(userA);

    const { data: updated, error: updateError } = await userA.client
      .from('studios')
      .update({
        name: 'Ari Clay Collective · สตูดิโอดินเผา',
        bio: 'Handbuilding and stoneware glazing in Soi Ari 4.',
      })
      .eq('id', studioId)
      .select('name, bio, verification_status')
      .single();

    expect(updateError).toBeNull();
    expect(updated).toEqual({
      name: 'Ari Clay Collective · สตูดิโอดินเผา',
      bio: 'Handbuilding and stoneware glazing in Soi Ari 4.',
      verification_status: 'unverified',
    });
  });

  it('blocks a non-admin User from self-approving their Studio', async () => {
    const studioId = await createStudio(userA);

    const { error: selfApproveError } = await userA.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', studioId);

    expect(selfApproveError).not.toBeNull();
  });

  it('blocks a non-admin User from inserting a Studio directly as pending', async () => {
    const { error: prePendingInsertError } = await userB.client
      .from('studios')
      .insert(
        studioRow(userB, {
          name: 'Premature Pending Studio',
          verification_status: 'pending',
        }),
      );

    expect(prePendingInsertError).not.toBeNull();
  });

  it('blocks a non-admin User from inserting a Studio directly as approved', async () => {
    const { error: preApprovedInsertError } = await userB.client
      .from('studios')
      .insert(
        studioRow(userB, {
          name: 'Sneaky Studio',
          verification_status: 'approved',
        }),
      );

    expect(preApprovedInsertError).not.toBeNull();
  });

  describe('verification_link on submit', () => {
    it('rejects a null verification_link', async () => {
      const studioId = await createStudio(userA);
      const { error: nullLinkError } = await userA.client
        .from('studios')
        .update({
          verification_status: 'pending',
          verification_link: null,
        })
        .eq('id', studioId);
      expect(nullLinkError).not.toBeNull();
    });

    it('rejects a blank verification_link', async () => {
      const studioId = await createStudio(userA);
      const { error: blankLinkError } = await userA.client
        .from('studios')
        .update({
          verification_status: 'pending',
          verification_link: '   ',
        })
        .eq('id', studioId);
      expect(blankLinkError).not.toBeNull();
    });

    it('accepts a non-empty verification_link and stores the private fields', async () => {
      const studioId = await createStudio(userA);
      const { data: submitted, error: submitError } = await userA.client
        .from('studios')
        .update({
          verification_status: 'pending',
          verification_link: 'https://instagram.com/ariclaycollective',
          verification_note: 'Check our workshop feed.',
        })
        .eq('id', studioId)
        .select('id, verification_status')
        .single();

      expect(submitError).toBeNull();
      expect(submitted).toEqual({
        id: studioId,
        verification_status: 'pending',
      });
      expect(await readPrivateFields(userA.client, studioId)).toMatchObject({
        verification_link: 'https://instagram.com/ariclaycollective',
        verification_note: 'Check our workshop feed.',
      });
    });
  });

  describe('pending Studio visibility', () => {
    it('hides a pending Studio from anon', async () => {
      const studioId = await createPendingStudio(userA);
      const { data: anonPending } = await anonClient
        .from('studios')
        .select('id, name')
        .eq('id', studioId);
      expect(anonPending).toEqual([]);
    });

    it('hides a pending Studio from other Users', async () => {
      const studioId = await createPendingStudio(userA);
      const { data: userBPending } = await userB.client
        .from('studios')
        .select('id, name')
        .eq('id', studioId);
      expect(userBPending).toEqual([]);
    });

    it('lets an Admin view all profiles', async () => {
      const { data: adminProfiles, error: adminProfilesError } =
        await adminUser.client
          .from('profiles')
          .select('id')
          .in('id', [userA.id, userB.id]);

      expect(adminProfilesError).toBeNull();
      expect(adminProfiles?.length).toBe(2);
    });

    it('lets an Admin view a pending Studio', async () => {
      const studioId = await createPendingStudio(userA);
      const { data: adminPending, error: adminPendingError } =
        await adminUser.client
          .from('studios')
          .select('id, verification_status')
          .eq('id', studioId)
          .single();

      expect(adminPendingError).toBeNull();
      expect(adminPending?.verification_status).toBe('pending');
    });

    it('lets an Admin approve a pending Studio', async () => {
      const studioId = await createPendingStudio(userA);
      const { data: approved, error: approveError } = await adminUser.client
        .from('studios')
        .update({ verification_status: 'approved' })
        .eq('id', studioId)
        .select('id, verification_status, verified_at')
        .single();

      expect(approveError).toBeNull();
      expect(approved?.verification_status).toBe('approved');
      expect(approved?.verified_at).toBeTruthy();
    });

    it('shows an approved Studio to anon', async () => {
      const studioId = await createStudio(userA, { approvedBy: adminUser });
      const { data: anonApproved, error: anonApprovedError } = await anonClient
        .from('studios')
        .select('id, name, verification_status')
        .eq('id', studioId)
        .single();

      expect(anonApprovedError).toBeNull();
      expect(anonApproved?.verification_status).toBe('approved');
    });

    it('shows an approved Studio to other Users', async () => {
      const studioId = await createStudio(userA, { approvedBy: adminUser });
      const { data: userBApproved, error: userBApprovedError } =
        await userB.client
          .from('studios')
          .select('id, name, verification_status')
          .eq('id', studioId)
          .single();

      expect(userBApprovedError).toBeNull();
      expect(userBApproved?.verification_status).toBe('approved');
    });
  });

  describe('rejected Studio', () => {
    const note =
      'Please add your studio bio and Bangkok neighborhood details (กรุณาระบุรายละเอียดเพิ่มเติม).';

    async function createRejectedStudio() {
      const studioId = await createStudio(userB);
      await submitForVerification(
        userB,
        studioId,
        'https://instagram.com/thonglormatcha',
      );
      const { error } = await adminUser.client
        .from('studios')
        .update({ verification_status: 'rejected', rejection_note: note })
        .eq('id', studioId);
      if (error) throw new Error(`Setup reject failed: ${error.message}`);
      return studioId;
    }

    it('creates an unverified Studio that the owner can submit', async () => {
      const { data: studioB, error: insertError } = await userB.client
        .from('studios')
        .insert(
          studioRow(userB, {
            name: 'Thonglor Matcha Studio',
            bio: 'Ceremonial matcha tasting.',
            primary_neighborhood: 'Thonglor',
            teaching_categories: ['Food'],
          }),
        )
        .select('id, verification_status')
        .single();

      expect(insertError).toBeNull();
      expect(studioB?.verification_status).toBe('unverified');

      const { error: submitBError } = await userB.client
        .from('studios')
        .update({
          verification_status: 'pending',
          verification_link: 'https://instagram.com/thonglormatcha',
        })
        .eq('id', studioB!.id);
      expect(submitBError).toBeNull();
    });

    it('lets an Admin reject a Studio with a rejection_note', async () => {
      const studioId = await createStudio(userB);
      await submitForVerification(
        userB,
        studioId,
        'https://instagram.com/thonglormatcha',
      );

      const { data: rejected, error: rejectError } = await adminUser.client
        .from('studios')
        .update({
          verification_status: 'rejected',
          rejection_note: note,
        })
        .eq('id', studioId)
        .select('id, verification_status, verified_at')
        .single();

      expect(rejectError).toBeNull();
      expect(rejected).toEqual({
        id: studioId,
        verification_status: 'rejected',
        verified_at: null,
      });
    });

    it('shows the owner their own rejected Studio and note', async () => {
      const studioId = await createRejectedStudio();
      const { data: ownerView } = await userB.client
        .from('studios')
        .select('verification_status')
        .eq('id', studioId)
        .single();

      expect(ownerView).toEqual({ verification_status: 'rejected' });
      expect(
        (await readPrivateFields(userB.client, studioId))?.rejection_note,
      ).toBe(note);
    });

    it('hides a rejected Studio from anon', async () => {
      const studioId = await createRejectedStudio();
      const { data: anonRejected } = await anonClient
        .from('studios')
        .select('id')
        .eq('id', studioId);
      expect(anonRejected).toEqual([]);
    });

    it('hides a rejected Studio from other Users', async () => {
      const studioId = await createRejectedStudio();
      const { data: userARejected } = await userA.client
        .from('studios')
        .select('id')
        .eq('id', studioId);
      expect(userARejected).toEqual([]);
    });

    it('requires a non-empty verification_link when resubmitting rejected -> pending', async () => {
      const studioId = await createRejectedStudio();
      const { error: resubmitNoLinkError } = await userB.client
        .from('studios')
        .update({
          verification_status: 'pending',
          verification_link: '',
        })
        .eq('id', studioId);
      expect(resubmitNoLinkError).not.toBeNull();
    });

    it('clears rejection_note and verified_at when resubmitting with a valid link', async () => {
      const studioId = await createRejectedStudio();
      const { data: resubmitted, error: resubmitError } = await userB.client
        .from('studios')
        .update({
          verification_status: 'pending',
          verification_link: 'https://instagram.com/thonglormatcha_v2',
        })
        .eq('id', studioId)
        .select('verification_status, verified_at')
        .single();

      expect(resubmitError).toBeNull();
      expect(resubmitted).toEqual({
        verification_status: 'pending',
        verified_at: null,
      });
      expect(await readPrivateFields(userB.client, studioId)).toMatchObject({
        verification_link: 'https://instagram.com/thonglormatcha_v2',
        rejection_note: null,
      });
    });
  });

  describe('private Host Verification columns on a visible Studio', () => {
    const privateColumns = [
      '*',
      'verification_link',
      'verification_note',
      'verification_documents',
      'rejection_note',
      'host_contact',
    ];

    it.each(privateColumns)('denies %s to anon', async (columns) => {
      const studioId = await createStudio(userA, { approvedBy: adminUser });
      const { error } = await anonClient
        .from('studios')
        .select(columns)
        .eq('id', studioId);
      expect(error?.code).toBe('42501');
    });

    it.each(privateColumns)('denies %s to other Users', async (columns) => {
      const studioId = await createStudio(userA, { approvedBy: adminUser });
      const { error } = await userB.client
        .from('studios')
        .select(columns)
        .eq('id', studioId);
      expect(error?.code).toBe('42501');
    });

    it('still serves the public columns to anon', async () => {
      const studioId = await createStudio(userA, { approvedBy: adminUser });
      const { data: publicView, error: publicError } = await anonClient
        .from('studios')
        .select('id, name, verification_status')
        .eq('id', studioId);
      expect(publicError).toBeNull();
      expect(publicView).toHaveLength(1);
    });
  });

  it('provides an injectable mocked email transport seam for Host Verification notifications', async () => {
    const mockHandle = createMockEmailTransport();

    const result = await mockHandle.transport.send({
      to: userA.email,
      subject: 'Welcome to Goooodstuff Bangkok',
      html: '<p>Your profile is ready.</p>',
      tags: [{ name: 'flow', value: 'onboarding' }],
    });

    expect(result.provider).toBe('mock');
    expect(result.id).toMatch(/^mock_email_/);
    expect(mockHandle.sentMessages).toHaveLength(1);
    expect(mockHandle.sentMessages[0].to).toBe(userA.email);
  });
});
