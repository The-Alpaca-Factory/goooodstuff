import { supabase } from '../lib/supabase';
import type { DbClient } from '../lib/supabase';
import { unwrapJoin } from './serviceHelpers';
import { rowsFrom, type Result } from './typedSupabase';
import type { NotificationItem } from '../utils/notificationText';

export const NOTIFICATION_LIST_LIMIT = 50;

const NOTIFICATION_SELECT = `
  id,
  event,
  booking_id,
  studio_id,
  created_at,
  read_at,
  bookings ( listings ( title ), sessions ( starts_at ) ),
  studios ( name )
`;

interface DbNotificationRow {
  id: string;
  event: string;
  booking_id: string | null;
  studio_id: string | null;
  created_at: string;
  read_at: string | null;
  bookings?: {
    listings?: { title: string } | { title: string }[] | null;
    sessions?: { starts_at: string } | { starts_at: string }[] | null;
  } | null;
  studios?: { name: string } | { name: string }[] | null;
}

export function mapNotificationRow(row: DbNotificationRow): NotificationItem {
  const booking = unwrapJoin(row.bookings);
  return {
    id: row.id,
    event: row.event,
    createdAt: row.created_at,
    readAt: row.read_at,
    listingTitle: unwrapJoin(booking?.listings)?.title ?? null,
    sessionStartsAt: unwrapJoin(booking?.sessions)?.starts_at ?? null,
    studioName: unwrapJoin(row.studios)?.name ?? null,
    hasBookingLink: row.booking_id !== null,
    hasStudioLink: row.studio_id !== null,
  };
}

export async function fetchMyNotifications(
  client: DbClient = supabase,
): Promise<Result<{ notifications: NotificationItem[] }>> {
  const { data, error } = await client
    .from('notifications')
    .select(NOTIFICATION_SELECT)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(NOTIFICATION_LIST_LIMIT);
  if (error) return { notifications: [], error: error.message };
  return {
    notifications: rowsFrom<DbNotificationRow>(data).map(mapNotificationRow),
    error: null,
  };
}

export async function fetchUnreadNotificationCount(
  client: DbClient = supabase,
): Promise<Result<{ count: number }>> {
  const { count, error } = await client
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  if (error) return { count: 0, error: error.message };
  return { count: count ?? 0, error: null };
}
