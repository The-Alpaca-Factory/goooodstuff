import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createMockEmailTransport,
  createResendEmailTransport,
} from '../../src/lib/emailTransport';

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
  let userAStudioId = '';
  let userBStudioId = '';

  beforeAll(async () => {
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

  it('blocks anon and other authenticated Users from reading or updating another User profile (RLS isolation)', async () => {
    // Anon cannot read profiles
    const { data: anonRows, error: anonError } = await anonClient
      .from('profiles')
      .select('id, display_name');

    expect(anonError).toBeNull();
    expect(anonRows).toEqual([]);

    // User A cannot read User B's profile
    const { data: crossRead, error: crossReadError } = await userA.client
      .from('profiles')
      .select('id, display_name')
      .eq('id', userB.id);

    expect(crossReadError).toBeNull();
    expect(crossRead).toEqual([]);

    // User A cannot update User B's profile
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

  it('allows User A to create an unverified Studio and edit their own Studio name and bio', async () => {
    const { data: inserted, error: insertError } = await userA.client
      .from('studios')
      .insert({
        owner_id: userA.id,
        name: 'Ari Clay Lab · สตูดิโอดินเผา',
        bio: 'Small-batch wheel-throwing sessions in Ari.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
        custom_categories: ['Ceramics'],
      })
      .select('id, verification_status, verified_at')
      .single();

    expect(insertError).toBeNull();
    expect(inserted?.verification_status).toBe('unverified');
    expect(inserted?.verified_at).toBeNull();
    userAStudioId = inserted!.id;

    // Owner can update name and bio
    const { data: updated, error: updateError } = await userA.client
      .from('studios')
      .update({
        name: 'Ari Clay Collective · สตูดิโอดินเผา',
        bio: 'Handbuilding and stoneware glazing in Soi Ari 4.',
      })
      .eq('id', userAStudioId)
      .select('name, bio, verification_status')
      .single();

    expect(updateError).toBeNull();
    expect(updated).toEqual({
      name: 'Ari Clay Collective · สตูดิโอดินเผา',
      bio: 'Handbuilding and stoneware glazing in Soi Ari 4.',
      verification_status: 'unverified',
    });
  });

  it('blocks non-admin Users from self-approving or inserting directly as pending or approved Studios', async () => {
    // User A cannot self-approve their unverified studio
    const { error: selfApproveError } = await userA.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', userAStudioId);

    expect(selfApproveError).not.toBeNull();

    // User B cannot insert a studio directly as pending
    const { error: prePendingInsertError } = await userB.client
      .from('studios')
      .insert({
        owner_id: userB.id,
        name: 'Premature Pending Studio',
        verification_status: 'pending',
      });

    expect(prePendingInsertError).not.toBeNull();

    // User B cannot insert a studio directly as approved
    const { error: preApprovedInsertError } = await userB.client
      .from('studios')
      .insert({
        owner_id: userB.id,
        name: 'Sneaky Studio',
        verification_status: 'approved',
      });

    expect(preApprovedInsertError).not.toBeNull();
  });

  it('requires a non-empty verification_link when submitting an unverified Studio for verification', async () => {
    const { error: nullLinkError } = await userA.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: null,
      })
      .eq('id', userAStudioId);
    expect(nullLinkError).not.toBeNull();

    const { error: blankLinkError } = await userA.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: '   ',
      })
      .eq('id', userAStudioId);
    expect(blankLinkError).not.toBeNull();

    const { data: submitted, error: submitError } = await userA.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: 'https://instagram.com/ariclaycollective',
        verification_note: 'Check our workshop feed.',
      })
      .eq('id', userAStudioId)
      .select('id, verification_status')
      .single();

    expect(submitError).toBeNull();
    expect(submitted).toEqual({
      id: userAStudioId,
      verification_status: 'pending',
    });
    expect(await readPrivateFields(userA.client, userAStudioId)).toMatchObject({
      verification_link: 'https://instagram.com/ariclaycollective',
      verification_note: 'Check our workshop feed.',
    });
  });

  it('hides pending Studios from anon and other Users until an Admin approves them', async () => {
    // Anon cannot see User A's pending studio
    const { data: anonPending } = await anonClient
      .from('studios')
      .select('id, name')
      .eq('id', userAStudioId);
    expect(anonPending).toEqual([]);

    // User B cannot see User A's pending studio
    const { data: userBPending } = await userB.client
      .from('studios')
      .select('id, name')
      .eq('id', userAStudioId);
    expect(userBPending).toEqual([]);

    // Admin CAN view all profiles and pending studios
    const { data: adminProfiles, error: adminProfilesError } =
      await adminUser.client
        .from('profiles')
        .select('id')
        .in('id', [userA.id, userB.id]);

    expect(adminProfilesError).toBeNull();
    expect(adminProfiles?.length).toBe(2);

    const { data: adminPending, error: adminPendingError } =
      await adminUser.client
        .from('studios')
        .select('id, verification_status')
        .eq('id', userAStudioId)
        .single();

    expect(adminPendingError).toBeNull();
    expect(adminPending?.verification_status).toBe('pending');

    // Admin approves User A's studio
    const { data: approved, error: approveError } = await adminUser.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', userAStudioId)
      .select('id, verification_status, verified_at')
      .single();

    expect(approveError).toBeNull();
    expect(approved?.verification_status).toBe('approved');
    expect(approved?.verified_at).toBeTruthy();

    // Now BOTH anon and User B CAN read the approved studio
    const { data: anonApproved, error: anonApprovedError } = await anonClient
      .from('studios')
      .select('id, name, verification_status')
      .eq('id', userAStudioId)
      .single();

    expect(anonApprovedError).toBeNull();
    expect(anonApproved?.verification_status).toBe('approved');

    const { data: userBApproved, error: userBApprovedError } =
      await userB.client
        .from('studios')
        .select('id, name, verification_status')
        .eq('id', userAStudioId)
        .single();

    expect(userBApprovedError).toBeNull();
    expect(userBApproved?.verification_status).toBe('approved');
  });

  it('allows an Admin to reject a Studio with rejection_note, keeps it hidden, and lets the owner resubmit rejected -> pending', async () => {
    const { data: studioB, error: insertError } = await userB.client
      .from('studios')
      .insert({
        owner_id: userB.id,
        name: 'Thonglor Matcha Studio',
        bio: 'Ceremonial matcha tasting.',
        primary_neighborhood: 'Thonglor',
        teaching_categories: ['Food'],
      })
      .select('id, verification_status')
      .single();

    expect(insertError).toBeNull();
    expect(studioB?.verification_status).toBe('unverified');
    userBStudioId = studioB!.id;

    const { error: submitBError } = await userB.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: 'https://instagram.com/thonglormatcha',
      })
      .eq('id', userBStudioId);
    expect(submitBError).toBeNull();

    const note =
      'Please add your studio bio and Bangkok neighborhood details (กรุณาระบุรายละเอียดเพิ่มเติม).';
    const { data: rejected, error: rejectError } = await adminUser.client
      .from('studios')
      .update({
        verification_status: 'rejected',
        rejection_note: note,
      })
      .eq('id', userBStudioId)
      .select('id, verification_status, verified_at')
      .single();

    expect(rejectError).toBeNull();
    expect(rejected).toEqual({
      id: userBStudioId,
      verification_status: 'rejected',
      verified_at: null,
    });

    // Owner (User B) can see their own rejected studio + note
    const { data: ownerView } = await userB.client
      .from('studios')
      .select('verification_status')
      .eq('id', userBStudioId)
      .single();

    expect(ownerView).toEqual({ verification_status: 'rejected' });
    expect(
      (await readPrivateFields(userB.client, userBStudioId))?.rejection_note,
    ).toBe(note);

    // Anon and User A CANNOT see the rejected studio
    const { data: anonRejected } = await anonClient
      .from('studios')
      .select('id')
      .eq('id', userBStudioId);
    expect(anonRejected).toEqual([]);

    const { data: userARejected } = await userA.client
      .from('studios')
      .select('id')
      .eq('id', userBStudioId);
    expect(userARejected).toEqual([]);

    // Resubmitting rejected -> pending still requires a non-empty verification_link
    const { error: resubmitNoLinkError } = await userB.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: '',
      })
      .eq('id', userBStudioId);
    expect(resubmitNoLinkError).not.toBeNull();

    // Resubmitting rejected -> pending with a valid verification_link clears rejection_note and verified_at
    const { data: resubmitted, error: resubmitError } = await userB.client
      .from('studios')
      .update({
        verification_status: 'pending',
        verification_link: 'https://instagram.com/thonglormatcha_v2',
      })
      .eq('id', userBStudioId)
      .select('verification_status, verified_at')
      .single();

    expect(resubmitError).toBeNull();
    expect(resubmitted).toEqual({
      verification_status: 'pending',
      verified_at: null,
    });
    expect(await readPrivateFields(userB.client, userBStudioId)).toMatchObject({
      verification_link: 'https://instagram.com/thonglormatcha_v2',
      rejection_note: null,
    });
  });

  it('denies private Host Verification columns to anon and other Users, even on a visible Studio', async () => {
    for (const client of [anonClient, userB.client]) {
      for (const columns of [
        '*',
        'verification_link',
        'verification_note',
        'verification_documents',
        'rejection_note',
        'host_contact',
      ]) {
        const { error } = await client
          .from('studios')
          .select(columns)
          .eq('id', userAStudioId);
        expect(error?.code).toBe('42501');
      }
    }

    const { data: publicView, error: publicError } = await anonClient
      .from('studios')
      .select('id, name, verification_status')
      .eq('id', userAStudioId);
    expect(publicError).toBeNull();
    expect(publicView).toHaveLength(1);
  });

  it('provides an injectable mocked Resend email transport seam for transactional notifications', async () => {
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

    // Also verify Resend transport serialization with an injected fetch spy
    const capturedRequests: Array<{
      url: string;
      body: Record<string, unknown>;
    }> = [];
    const resendTransport = createResendEmailTransport({
      apiKey: 're_test_mock_key',
      fetchImpl: async (input, init) => {
        capturedRequests.push({
          url: String(input),
          body: JSON.parse(String(init?.body ?? '{}')) as Record<
            string,
            unknown
          >,
        });
        return new Response(JSON.stringify({ id: 're_msg_123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    const resendResult = await resendTransport.send({
      to: userB.email,
      subject: 'Studio verification update',
      html: '<p>Please review your studio profile.</p>',
    });

    expect(resendResult.provider).toBe('resend');
    expect(resendResult.id).toBe('re_msg_123');
    expect(capturedRequests).toHaveLength(1);
    expect(capturedRequests[0].url).toBe('https://api.resend.com/emails');
    expect(capturedRequests[0].body.to).toEqual([userB.email]);
  });
});
