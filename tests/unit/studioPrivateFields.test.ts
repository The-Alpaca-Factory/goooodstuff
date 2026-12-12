import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { StudioPublicRow } from '../../src/lib/supabase';
import {
  attachStudioPrivateFields,
  attachStudioPrivateFieldsToOne,
} from '../../src/services/studioPrivateFields';

function publicRow(id: string): StudioPublicRow {
  return {
    id,
    owner_id: 'owner',
    name: `Studio ${id}`,
    bio: '',
    primary_neighborhood: 'Ari',
    teaching_categories: [],
    custom_categories: [],
    verification_status: 'pending',
    verified_at: null,
    default_meeting_point: '',
    default_meeting_note: '',
    default_google_maps_url: null,
    default_promptpay_qr_url: null,
    default_promptpay_account_name: null,
    default_promptpay_id: null,
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  };
}

function clientReturning(result: { data: unknown; error: unknown }) {
  const rpc = vi.fn().mockResolvedValue(result);
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe('attachStudioPrivateFields', () => {
  it('merges RPC fields by studio id and defaults studios the caller cannot see', async () => {
    const { client, rpc } = clientReturning({
      data: [
        {
          studio_id: 's1',
          verification_link: 'https://instagram.com/ariclay',
          verification_note: 'Open weekends',
          verification_documents: [],
          rejection_note: null,
          host_contact: '@ariclay_line',
        },
      ],
      error: null,
    });

    const res = await attachStudioPrivateFields(client, [
      publicRow('s1'),
      publicRow('s2'),
    ]);

    expect(rpc).toHaveBeenCalledWith('get_studio_private_fields', {
      p_studio_ids: ['s1', 's2'],
    });
    expect(res.error).toBeNull();
    expect(res.rows[0]).toMatchObject({
      id: 's1',
      verification_link: 'https://instagram.com/ariclay',
      verification_note: 'Open weekends',
      host_contact: '@ariclay_line',
    });
    expect(res.rows[1]).toMatchObject({
      id: 's2',
      verification_link: null,
      verification_note: null,
      verification_documents: [],
      rejection_note: null,
      host_contact: null,
    });
  });

  it('skips the RPC for an empty list or a missing row', async () => {
    const { client, rpc } = clientReturning({ data: [], error: null });

    expect(await attachStudioPrivateFields(client, [])).toEqual({
      rows: [],
      error: null,
    });
    expect(await attachStudioPrivateFieldsToOne(client, null)).toEqual({
      row: null,
      error: null,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('returns the rows with empty private fields and the error when the RPC fails', async () => {
    const { client } = clientReturning({
      data: null,
      error: { message: 'permission denied' },
    });

    const res = await attachStudioPrivateFieldsToOne(client, publicRow('s1'));

    expect(res.error).toBe('permission denied');
    expect(res.row).toMatchObject({ id: 's1', verification_link: null });
  });
});
