import {
  STUDIO_PUBLIC_COLUMNS,
  type DbClient,
  type ProfileRow,
  type StudioPublicRow,
  type StudioRow,
} from '../lib/supabase';
import { attachStudioPrivateFieldsToOne } from './studioPrivateFields';

export interface ProfileDbPatch {
  display_name?: string;
  contact_phone_or_line?: string | null;
  interests?: string[];
  custom_categories?: string[];
  favorite_neighborhoods?: string[];
  onboarding_completed?: boolean;
}

export interface StudioDbUpsertInput {
  name: string;
  bio?: string;
  primary_neighborhood: string;
  default_meeting_point?: string;
  teaching_categories: string[];
  custom_categories: string[];
}

// A key is missing when its read failed, so the caller keeps the value it already holds.
export interface AccountSnapshot {
  profile?: ProfileRow | null;
  studio?: StudioRow | null;
}

// onProfile runs before the Studio private-fields call, so the profile lands first as it always has.
export async function fetchAccount(
  client: DbClient,
  userId: string,
  onProfile: (profile: ProfileRow | null) => void = () => {},
): Promise<AccountSnapshot> {
  const [profileRes, studioRes] = await Promise.all([
    client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle<ProfileRow>(),
    client
      .from('studios')
      .select(STUDIO_PUBLIC_COLUMNS)
      .eq('owner_id', userId)
      .maybeSingle<StudioPublicRow>(),
  ]);

  const snapshot: AccountSnapshot = {};
  if (!profileRes.error) {
    snapshot.profile = profileRes.data ?? null;
    onProfile(snapshot.profile);
  }
  if (!studioRes.error) {
    const withPrivate = await attachStudioPrivateFieldsToOne(
      client,
      studioRes.data,
    );
    if (!withPrivate.error) {
      snapshot.studio = withPrivate.row;
    }
  }
  return snapshot;
}

export async function updateProfile(
  client: DbClient,
  userId: string,
  patch: ProfileDbPatch,
): Promise<{ profile: ProfileRow | null; error: string | null }> {
  const { data, error } = await client
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select('*')
    .single<ProfileRow>();

  if (error) {
    return { profile: null, error: error.message };
  }
  return { profile: data ?? null, error: null };
}

export async function saveStudio(
  client: DbClient,
  userId: string,
  input: StudioDbUpsertInput,
  exists: boolean,
): Promise<{ studio: StudioRow | null; error: string | null }> {
  const query = exists
    ? client
        .from('studios')
        .update({
          name: input.name,
          ...(input.bio !== undefined ? { bio: input.bio } : {}),
          primary_neighborhood: input.primary_neighborhood,
          ...(input.default_meeting_point !== undefined
            ? { default_meeting_point: input.default_meeting_point }
            : {}),
          teaching_categories: input.teaching_categories,
          custom_categories: input.custom_categories,
        })
        .eq('owner_id', userId)
    : client.from('studios').insert({
        owner_id: userId,
        name: input.name,
        bio: input.bio ?? '',
        primary_neighborhood: input.primary_neighborhood,
        default_meeting_point: input.default_meeting_point ?? '',
        teaching_categories: input.teaching_categories,
        custom_categories: input.custom_categories,
        verification_status: 'unverified',
      });

  const { data, error } = await query
    .select(STUDIO_PUBLIC_COLUMNS)
    .single<StudioPublicRow>();

  if (error) {
    return { studio: null, error: error.message };
  }
  const withPrivate = await attachStudioPrivateFieldsToOne(client, data);
  if (withPrivate.error) {
    return { studio: null, error: withPrivate.error };
  }
  return { studio: withPrivate.row, error: null };
}
