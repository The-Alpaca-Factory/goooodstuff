import { getAnonSupabase } from '../lib/supabase';
import type { Listing } from '../../shared/types';
import {
  LISTING_CARD_COLUMNS,
  PUBLIC_LISTINGS_VIEW,
} from '../../shared/services/listingCardQuery';
import {
  mapPublishedListingRows,
  type DbListingCardRow,
  type DbSessionCardRow,
} from '../../shared/services/listingCardMapper';
import { rowFrom } from './typedSupabase';

// At most the API's max_rows, so one request is one page
const PAGE_SIZE = 1000;

export interface StudioSchedule {
  studio: {
    slug: string;
    name: string;
    bio: string;
    neighborhood: string;
  };
  // Only the Listings the public can see, each with its upcoming Open and Full Sessions
  listings: Listing[];
}

interface Page {
  data: unknown[] | null;
  count: number | null;
  error: { message: string } | null;
}

// The API cuts a long answer without an error, so read until the exact count is in
async function readAll<Row extends { id: string }>(
  readPage: (from: number, to: number) => PromiseLike<Page>,
): Promise<Row[]> {
  const rows = new Map<string, Row>();
  let read = 0;
  for (;;) {
    const { data, count, error } = await readPage(read, read + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = (data ?? []) as Row[];
    for (const row of page) rows.set(row.id, row);
    read += page.length;
    if (page.length === 0 || read >= (count ?? 0)) return [...rows.values()];
  }
}

// Null is a Studio the public cannot see; a failed read throws.
// The client is anonymous on purpose: an owner must see what a Visitor sees.
export async function fetchStudioSchedule(
  slug: string,
  now: Date = new Date(),
): Promise<StudioSchedule | null> {
  const client = await getAnonSupabase();
  const { data: studio, error } = await client
    .from('studios')
    .select('id, slug, name, bio, primary_neighborhood')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!studio) return null;

  const [listingRows, sessionRows] = await Promise.all([
    readAll<DbListingCardRow>((from, to) =>
      client
        .from(PUBLIC_LISTINGS_VIEW)
        .select(LISTING_CARD_COLUMNS, { count: 'exact' })
        .eq('studio_id', studio.id)
        .order('id')
        .range(from, to),
    ),
    readAll<DbSessionCardRow>((from, to) =>
      client
        .from('sessions')
        .select(
          'id, listing_id, starts_at, ends_at, capacity, booked_seats, status, listings!inner(studio_id)',
          { count: 'exact' },
        )
        .eq('listings.studio_id', studio.id)
        .neq('status', 'cancelled')
        .gt('starts_at', now.toISOString())
        .order('starts_at')
        .order('id')
        .range(from, to),
    ),
  ]);

  const sessions = new Map<string, DbSessionCardRow[]>();
  for (const row of sessionRows) {
    const list = sessions.get(row.listing_id);
    if (list) list.push(row);
    else sessions.set(row.listing_id, [row]);
  }

  return {
    studio: {
      slug: rowFrom<{ slug: string }>(studio).slug,
      name: studio.name,
      bio: studio.bio,
      neighborhood: studio.primary_neighborhood,
    },
    listings: mapPublishedListingRows(
      listingRows.map((row) => ({ ...row, sessions: sessions.get(row.id) })),
      now,
    ),
  };
}
