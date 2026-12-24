import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { TestUserContext } from './supabaseTestClients';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

// Files run in parallel on one database: every slug and name carries a random part.
export function uniqueSuffix(bytes = 4): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function futureIsoRange(
  daysAhead: number,
  startHourUtc = 0,
  durationHours = 2,
) {
  const start = new Date(
    Date.now() + daysAhead * DAY_MS + startHourUtc * HOUR_MS,
  );
  const end = new Date(start.getTime() + durationHours * HOUR_MS);
  return { starts_at: start.toISOString(), ends_at: end.toISOString() };
}

// Same range in the camelCase shape that hostListingsService takes, on a whole hour.
export function futureSessionRange(
  daysAhead: number,
  startHourUtc = 7,
  durationHours = 2,
) {
  const start = new Date(
    Date.now() + daysAhead * DAY_MS + startHourUtc * HOUR_MS,
  );
  start.setUTCMinutes(0, 0, 0);
  const end = new Date(start.getTime() + durationHours * HOUR_MS);
  return { startsAt: start.toISOString(), endsAt: end.toISOString() };
}

export function studioRow(
  owner: TestUserContext,
  overrides: Record<string, unknown> = {},
) {
  return {
    owner_id: owner.id,
    name: `Integration Studio ${uniqueSuffix()}`,
    bio: 'Studio for an integration test.',
    primary_neighborhood: 'Ari',
    teaching_categories: ['Craft'],
    ...overrides,
  };
}

export function listingRow(
  studioId: string,
  overrides: Record<string, unknown> = {},
) {
  const price = (overrides.price as number | undefined) ?? 0;
  return {
    studio_id: studioId,
    slug: `itest-${uniqueSuffix()}`,
    title: 'Integration listing',
    tagline: 'Listing for an integration test.',
    category: 'Craft',
    neighborhood: 'Ari',
    meeting_point: 'Soi Ari 4',
    price,
    duration_hours: 2,
    max_group_size: 6,
    cancellation_policy: 'free_24h',
    status: 'published',
    ...(price > 0
      ? { promptpay_qr_url: 'https://example.com/static-promptpay-qr.png' }
      : {}),
    ...overrides,
  };
}

export function sessionRow(
  listingId: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    listing_id: listingId,
    ...futureIsoRange(3),
    capacity: 10,
    status: 'open',
    ...overrides,
  };
}

function fail(what: string, message: string | undefined): never {
  throw new Error(`Setup ${what} failed: ${message ?? 'no row returned'}`);
}

// `approvedBy` is an admin; without it the Studio stays unverified.
export async function createStudio(
  owner: TestUserContext,
  options: {
    approvedBy?: TestUserContext;
    overrides?: Record<string, unknown>;
  } = {},
): Promise<string> {
  const { data, error } = await owner.client
    .from('studios')
    .insert(studioRow(owner, options.overrides))
    .select('id')
    .single();
  if (error || !data) fail('studio', error?.message);

  if (options.approvedBy) {
    const { error: approveError } = await options.approvedBy.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', data.id);
    if (approveError) fail('studio approval', approveError.message);
  }
  return data.id;
}

export async function createListing(
  client: SupabaseClient,
  studioId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; slug: string }> {
  const { data, error } = await client
    .from('listings')
    .insert(listingRow(studioId, overrides))
    .select('id, slug')
    .single();
  if (error || !data) fail('listing', error?.message);
  return data;
}

export async function createSession(
  client: SupabaseClient,
  listingId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const { data, error } = await client
    .from('sessions')
    .insert(sessionRow(listingId, overrides))
    .select('id')
    .single();
  if (error || !data) fail('session', error?.message);
  return data.id;
}

// An approved Studio with one published Listing and one open Session.
export async function createBookableSession(options: {
  host: TestUserContext;
  admin: TestUserContext;
  listing?: Record<string, unknown>;
  session?: Record<string, unknown>;
  studio?: Record<string, unknown>;
}): Promise<{
  studioId: string;
  listingId: string;
  slug: string;
  sessionId: string;
}> {
  const studioId = await createStudio(options.host, {
    approvedBy: options.admin,
    overrides: options.studio,
  });
  const listing = await createListing(
    options.host.client,
    studioId,
    options.listing,
  );
  const sessionId = await createSession(
    options.host.client,
    listing.id,
    options.session,
  );
  return { studioId, listingId: listing.id, slug: listing.slug, sessionId };
}

const SLIP_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

// The database refuses a Transfer Slip path with no stored file.
export async function storeSlip(
  guest: TestUserContext,
  path = `${guest.id}/slip-${uniqueSuffix()}.png`,
): Promise<string> {
  const { error } = await guest.client.storage
    .from('transfer-slips')
    .upload(path, SLIP_PNG, { contentType: 'image/png' });
  if (error) fail('slip upload', error.message);
  return path;
}
