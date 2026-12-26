import { supabase } from '../lib/supabase';
import type { DbClient } from '../lib/supabase';
import {
  getOwnerError,
  isSessionOfAnother,
  NOT_OWNER_ERROR,
  unwrapJoin,
} from './serviceHelpers';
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
  bookings ( session_id, listings ( slug, title ), sessions ( starts_at ) ),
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
    session_id: string | null;
    listings?:
      | { slug: string; title: string }
      | { slug: string; title: string }[]
      | null;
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
    bookingId: row.booking_id,
    studioId: row.studio_id,
    listingSlug: unwrapJoin(booking?.listings)?.slug ?? null,
    sessionId: booking?.session_id ?? null,
  };
}

export async function fetchMyNotifications(
  ownerId: string,
  client: DbClient = supabase,
): Promise<Result<{ notifications: NotificationItem[]; notOwner?: boolean }>> {
  const { data, error } = await client
    .from('notifications')
    .select(NOTIFICATION_SELECT)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(NOTIFICATION_LIST_LIMIT);
  // Checked after the answer, so a normal read starts as soon as before
  if (await isSessionOfAnother(client, ownerId)) {
    return { notifications: [], error: null, notOwner: true };
  }
  if (error) return { notifications: [], error: error.message };
  return {
    notifications: rowsFrom<DbNotificationRow>(data).map(mapNotificationRow),
    error: null,
  };
}

export async function fetchUnreadNotificationCount(
  ownerId: string,
  client: DbClient = supabase,
): Promise<Result<{ count: number; notOwner?: boolean }>> {
  const { count, error } = await client
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  if (await isSessionOfAnother(client, ownerId)) {
    return { count: 0, error: null, notOwner: true };
  }
  if (error) return { count: 0, error: error.message };
  return { count: count ?? 0, error: null };
}

const getReadStateOwnerError = (client: DbClient, ownerId: string) =>
  getOwnerError(
    client,
    ownerId,
    'Please sign in to mark notifications as read.',
    NOT_OWNER_ERROR,
  );

export async function markNotificationRead(
  ownerId: string,
  id: string,
  client: DbClient = supabase,
): Promise<Result> {
  const ownerError = await getReadStateOwnerError(client, ownerId);
  if (ownerError) return { error: ownerError };
  const { error } = await client.rpc('mark_notification_read', { p_id: id });
  return { error: error?.message ?? null };
}

export async function markAllNotificationsRead(
  ownerId: string,
  client: DbClient = supabase,
): Promise<Result> {
  const ownerError = await getReadStateOwnerError(client, ownerId);
  if (ownerError) return { error: ownerError };
  const { error } = await client.rpc('mark_all_notifications_read');
  return { error: error?.message ?? null };
}
