import {
  STUDIO_PUBLIC_COLUMNS,
  type DbClient,
  type ProfileRow,
  type StudioPublicRow,
  type StudioRow,
} from '../lib/supabase';
import type { Language } from '../../shared/i18n/language';
import { attachStudioPrivateFieldsToOne } from './studioPrivateFields';

export interface ProfileDbPatch {
  display_name?: string;
  contact_phone_or_line?: string | null;
  interests?: string[];
  custom_categories?: string[];
  favorite_neighborhoods?: string[];
  onboarding_completed?: boolean;
  language?: Language;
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

  // A failed read leaves that part out of the snapshot; the Profile page shows a load error with Retry (#488)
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
