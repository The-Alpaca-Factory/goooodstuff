import type { DbClient } from '../lib/supabase';
import { getOwnerError, resolveClient } from './serviceHelpers';

const TABLE = 'saved_listings';
const SIGN_IN = 'Sign in to see your saved activities.';
// Only this foreign key: a violation of the User's one must not drop the list
const isGone = (error: { code?: string; message: string }) =>
  error.code === '23503' &&
  error.message.includes('saved_listings_listing_slug_fkey');

interface Options {
  client?: DbClient;
}

export async function fetchSavedSlugs(
  userId: string,
  options?: Options,
): Promise<{ slugs: string[]; error: string | null }> {
  const client = resolveClient(options);
  // Another User's session would read an empty list, not an error
  const ownerError = await getOwnerError(client, userId, SIGN_IN);
  if (ownerError) return { slugs: [], error: ownerError };
  const { data, error } = await client
    .from(TABLE)
    .select('listing_slug')
    .eq('user_id', userId)
    .order('created_at')
    .order('listing_slug');
  if (error) return { slugs: [], error: error.message };
  return { slugs: data.map((row) => row.listing_slug), error: null };
}

// Safe to repeat. `gone` holds the slugs with no Listing, which can never be stored.
export async function addSavedListings(
  userId: string,
  slugs: string[],
  options?: Options,
): Promise<{ added: string[]; gone: string[]; error: string | null }> {
  const client = resolveClient(options);
  const ownerError = await getOwnerError(client, userId, SIGN_IN);
  if (ownerError) return { added: [], gone: [], error: ownerError };
  const insert = (batch: string[]) =>
    client.from(TABLE).upsert(
      batch.map((slug) => ({ user_id: userId, listing_slug: slug })),
      { onConflict: 'user_id,listing_slug', ignoreDuplicates: true },
    );

  const all = await insert(slugs);
  if (!all.error) return { added: slugs, gone: [], error: null };
  if (!isGone(all.error)) {
    return { added: [], gone: [], error: all.error.message };
  }
  const added: string[] = [];
  const gone: string[] = [];
  for (const slug of slugs) {
    const { error } = await insert([slug]);
    if (!error) added.push(slug);
    else if (isGone(error)) gone.push(slug);
    else return { added, gone, error: error.message };
  }
  return { added, gone, error: null };
}

export async function removeSavedListing(
  userId: string,
  slug: string,
  options?: Options,
): Promise<{ error: string | null }> {
  const client = resolveClient(options);
  // RLS would delete nothing for another session and report no error
  const ownerError = await getOwnerError(client, userId, SIGN_IN);
  if (ownerError) return { error: ownerError };
  const { error } = await client
    .from(TABLE)
    .delete()
    .eq('user_id', userId)
    .eq('listing_slug', slug);
  return { error: error?.message ?? null };
}
