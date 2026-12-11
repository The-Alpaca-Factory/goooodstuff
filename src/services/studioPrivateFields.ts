import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  StudioPrivateField,
  StudioPublicRow,
  StudioRow,
} from '../lib/supabase';

type StudioPrivateFields = Pick<StudioRow, StudioPrivateField>;

interface StudioPrivateFieldsRow extends StudioPrivateFields {
  studio_id: string;
}

type WithPrivateFields<T> = T & StudioPrivateFields;

const EMPTY_PRIVATE_FIELDS: StudioPrivateFields = {
  verification_link: null,
  verification_note: null,
  verification_documents: [],
  rejection_note: null,
  host_contact: null,
};

export async function attachStudioPrivateFields<T extends StudioPublicRow>(
  client: SupabaseClient,
  rows: T[],
): Promise<{ rows: WithPrivateFields<T>[]; error: string | null }> {
  if (rows.length === 0) {
    return { rows: [], error: null };
  }

  const { data, error } = await client.rpc('get_studio_private_fields', {
    p_studio_ids: rows.map((row) => row.id),
  });

  if (error) {
    return {
      rows: rows.map((row) => ({ ...row, ...EMPTY_PRIVATE_FIELDS })),
      error: error.message,
    };
  }

  const byStudioId = new Map(
    ((data ?? []) as StudioPrivateFieldsRow[]).map(
      ({ studio_id, ...fields }) => [studio_id, fields],
    ),
  );

  return {
    rows: rows.map((row) => ({
      ...row,
      ...EMPTY_PRIVATE_FIELDS,
      ...byStudioId.get(row.id),
    })),
    error: null,
  };
}

export async function attachStudioPrivateFieldsToOne<T extends StudioPublicRow>(
  client: SupabaseClient,
  row: T,
): Promise<{ row: WithPrivateFields<T>; error: string | null }>;
export async function attachStudioPrivateFieldsToOne<T extends StudioPublicRow>(
  client: SupabaseClient,
  row: T | null,
): Promise<{ row: WithPrivateFields<T> | null; error: string | null }>;
export async function attachStudioPrivateFieldsToOne<T extends StudioPublicRow>(
  client: SupabaseClient,
  row: T | null,
): Promise<{ row: WithPrivateFields<T> | null; error: string | null }> {
  if (!row) {
    return { row: null, error: null };
  }
  const result = await attachStudioPrivateFields(client, [row]);
  return { row: result.rows[0], error: result.error };
}
