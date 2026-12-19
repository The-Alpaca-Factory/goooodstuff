import type { SupabaseClient } from '@supabase/supabase-js';
import type { BookingLifecycleEvent } from './routes/bookingLifecycle';
import type { HostVerificationEvent } from './routes/hostVerification';

export type TriggerEvent = BookingLifecycleEvent | HostVerificationEvent;

export interface CallerRoles {
  isGuest: boolean;
  isOwner: boolean;
  isAdmin: boolean;
}

// Who may send each notification; slip_overdue is a system job, so no user role qualifies
export function canTrigger(
  event: TriggerEvent,
  { isGuest, isOwner, isAdmin }: CallerRoles,
): boolean {
  switch (event) {
    case 'slip_uploaded':
    case 'guest_cancelled':
    case 'free_booking_confirmed':
      return isGuest;
    case 'booking_approved':
    case 'booking_rejected':
    case 'session_cancelled':
    case 'booking_refunded':
      return isOwner || isAdmin;
    case 'host_applied':
      return isOwner;
    case 'host_approved':
    case 'host_rejected':
      return isAdmin;
    case 'slip_overdue':
      return false;
  }
}

export async function loadCallerIsAdmin(
  db: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const { data } = await db
    .from('profiles')
    .select('is_admin')
    .eq('id', userId)
    .maybeSingle<{ is_admin: boolean }>();
  return Boolean(data?.is_admin);
}
