-- #617: a Session the Host marked Full stays Full until the Host reopens it; a sold-out one still reopens by itself.

alter table public.sessions
  add column host_marked_full boolean not null default false;

-- Full with Seats left can only be a Host's choice today, so the migration reopens nothing.
update public.sessions
   set host_marked_full = true
 where status = 'full'
   and booked_seats < capacity;

alter table public.sessions
  add constraint chk_sessions_host_marked_is_not_open
  check (not host_marked_full or status <> 'open');

-- Clients write every column except the mark. A new client-written column needs its own grant here.
revoke insert, update on public.sessions from anon, authenticated;
grant insert (
  id, listing_id, starts_at, ends_at, capacity, booked_seats, status, cancel_reason, created_at, updated_at
), update (
  id, listing_id, starts_at, ends_at, capacity, booked_seats, status, cancel_reason, created_at, updated_at
) on public.sessions to anon, authenticated;

-- Marks a Session Full (true) or reopens it (false)
create or replace function public.host_set_session_full(
  p_session_id uuid,
  p_marked_full boolean
)
returns public.sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.sessions;
begin
  select s.*
    into v_session
    from public.sessions s
    join public.listings l on l.id = s.listing_id
    join public.studios st on st.id = l.studio_id
   where s.id = p_session_id
     and st.owner_id = v_user_id
   for update of s;

  if not found then
    raise exception 'Session not found or access denied'
      using errcode = '42501';
  end if;

  if p_marked_full is null then
    raise exception 'Say whether to mark the Session Full or reopen it'
      using errcode = '22004';
  end if;

  if v_session.status = 'cancelled' then
    raise exception 'A Cancelled Session cannot be marked Full or reopened'
      using errcode = '22023';
  end if;

  update public.sessions
     set host_marked_full = p_marked_full,
         status = case
           when p_marked_full or booked_seats >= capacity then 'full'
           else 'open'
         end
   where id = p_session_id
   returning * into v_session;

  return v_session;
end;
$$;

revoke all on function public.host_set_session_full(uuid, boolean) from public, anon;
grant execute on function public.host_set_session_full(uuid, boolean) to authenticated;

create or replace function public.host_update_session(
  p_session_id uuid,
  p_capacity integer,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null,
  p_status text default null
)
returns public.sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.sessions;
  v_next_starts timestamptz;
  v_next_ends timestamptz;
  v_next_status text;
begin
  if v_user_id is null then
    raise exception 'Session not found or access denied'
      using errcode = '42501';
  end if;

  select s.*
    into v_session
    from public.sessions s
    join public.listings l on l.id = s.listing_id
    join public.studios st on st.id = l.studio_id
   where s.id = p_session_id
     and st.owner_id = v_user_id
   for update of s;

  if not found then
    raise exception 'Session not found or access denied'
      using errcode = '42501';
  end if;

  if p_capacity is null or p_capacity < 1 then
    raise exception 'Session capacity must be at least 1'
      using errcode = '23514';
  end if;

  if p_capacity < v_session.booked_seats then
    raise exception 'Cannot reduce session capacity to % because % seat(s) are already booked',
      p_capacity, v_session.booked_seats
      using errcode = '23514';
  end if;

  v_next_starts := coalesce(p_starts_at, v_session.starts_at);
  v_next_ends := coalesce(p_ends_at, v_session.ends_at);
  if v_next_ends <= v_next_starts then
    raise exception 'Session end time must be after start time'
      using errcode = '23514';
  end if;

  -- The live frontend still sends Open or Full from a stale read, so only Cancelled is taken from the caller
  v_next_status := case
    when p_status = 'cancelled'
      or (p_status is null and v_session.status = 'cancelled') then 'cancelled'
    when v_session.host_marked_full
      or v_session.booked_seats >= p_capacity then 'full'
    else 'open'
  end;

  update public.sessions
     set capacity = p_capacity,
         starts_at = v_next_starts,
         ends_at = v_next_ends,
         status = v_next_status
   where id = p_session_id
   returning * into v_session;

  return v_session;
end;
$$;

revoke all on function public.host_update_session(uuid, integer, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.host_update_session(uuid, integer, timestamptz, timestamptz, text) to authenticated;

create or replace function public.guest_cancel_booking(
  p_booking_id uuid
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_lookup record;
  v_session record;
  v_booking public.bookings;
  v_new_booked_seats integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required to cancel a booking'
      using errcode = '42501';
  end if;

  select b.id, b.session_id, b.guest_user_id
    into v_lookup
    from public.bookings b
   where b.id = p_booking_id;

  if not found then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_lookup.guest_user_id is distinct from v_user_id then
    raise exception 'Forbidden: only the booking guest can cancel this booking'
      using errcode = '42501';
  end if;

  -- Lock Session before Booking to match create_* / host_reject_booking lock ordering
  select s.id, s.starts_at, s.capacity, s.booked_seats, s.status
    into v_session
    from public.sessions s
   where s.id = v_lookup.session_id
   for update;

  if not found then
    raise exception 'Session not found'
      using errcode = 'P0002';
  end if;

  select b.*
    into v_booking
    from public.bookings b
   where b.id = p_booking_id
   for update;

  if not found then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_booking.status not in ('pending_verification', 'confirmed') then
    raise exception 'Only upcoming bookings can be cancelled (current status: %)',
      v_booking.status
      using errcode = '22023';
  end if;

  -- Enforce immutable snapshotted Cancellation Policy (never re-read listings.cancellation_policy)
  if v_booking.cancellation_policy_snapshot = 'reschedule_48h' then
    raise exception 'Self-cancellation is not available under the 48-hour reschedule policy; please contact the host at least 48 hours before the session starts'
      using errcode = '22023';
  end if;

  if v_booking.cancellation_policy_snapshot = 'non_refundable'
     or v_booking.cancellation_policy_snapshot <> 'free_24h' then
    raise exception 'This booking is non-refundable under its cancellation policy'
      using errcode = '22023';
  end if;

  if v_session.starts_at <= now() + interval '24 hours' then
    raise exception 'Free cancellation is only available more than 24 hours before the session starts'
      using errcode = '22023';
  end if;

  v_new_booked_seats := greatest(0, v_session.booked_seats - v_booking.seat_count);

  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when status = 'full' and not host_marked_full
             and v_new_booked_seats < capacity then 'open'
           else status
         end,
         updated_at = now()
   where id = v_session.id;

  update public.bookings
     set status = case
           when v_booking.total > 0 then 'cancelled_refund_pending'
           else 'cancelled'
         end,
         cancelled_at = now(),
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

revoke all on function public.guest_cancel_booking(uuid) from public, anon;
grant execute on function public.guest_cancel_booking(uuid) to authenticated;

create or replace function public.host_reject_booking(
  p_booking_id uuid,
  p_reason text
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_reason text := trim(coalesce(p_reason, ''));
  v_lookup record;
  v_session record;
  v_booking public.bookings;
  v_new_booked_seats integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required to reject bookings'
      using errcode = '42501';
  end if;

  if v_reason = '' then
    raise exception 'A rejection reason is required'
      using errcode = '22023';
  end if;

  select b.id, b.session_id, b.studio_id, st.owner_id
    into v_lookup
    from public.bookings b
    join public.studios st on st.id = b.studio_id
   where b.id = p_booking_id;

  if not found then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_lookup.owner_id is distinct from v_user_id then
    raise exception 'Forbidden: only the owning studio host can reject this booking'
      using errcode = '42501';
  end if;

  -- Lock Session before Booking to match create_free_booking / create_paid_booking lock ordering
  select s.id, s.capacity, s.booked_seats, s.status
    into v_session
    from public.sessions s
   where s.id = v_lookup.session_id
   for update;

  select b.*
    into v_booking
    from public.bookings b
   where b.id = p_booking_id
   for update;

  if not found then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_booking.status <> 'pending_verification' then
    raise exception 'Only pending verification bookings can be rejected (current status: %)',
      v_booking.status
      using errcode = '22023';
  end if;

  update public.bookings
     set status = 'rejected',
         rejection_reason = v_reason,
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  v_new_booked_seats := greatest(0, v_session.booked_seats - v_booking.seat_count);

  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when status = 'full' and not host_marked_full
             and v_new_booked_seats < capacity then 'open'
           else status
         end,
         updated_at = now()
   where id = v_session.id;

  return v_booking;
end;
$$;

revoke all on function public.host_reject_booking(uuid, text) from public, anon;
grant execute on function public.host_reject_booking(uuid, text) to authenticated;

create or replace function public.system_reject_duplicate_slip(
  p_booking_id uuid,
  p_verification_id uuid
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lookup record;
  v_session record;
  v_booking public.bookings;
  v_new_booked_seats integer;
begin
  if not exists (
    select 1
      from public.payment_verifications pv
     where pv.id = p_verification_id
       and pv.booking_id = p_booking_id
       and pv.status = 'duplicate'
  ) then
    raise exception 'A duplicate verification for this booking is required'
      using errcode = '22023';
  end if;

  select b.id, b.session_id
    into v_lookup
    from public.bookings b
   where b.id = p_booking_id;

  if not found then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  -- Lock Session before Booking to match create_paid_booking and host_reject_booking
  select s.id, s.capacity, s.booked_seats, s.status
    into v_session
    from public.sessions s
   where s.id = v_lookup.session_id
   for update;

  select b.*
    into v_booking
    from public.bookings b
   where b.id = p_booking_id
   for update;

  if v_booking.status <> 'pending_verification' then
    raise exception 'Only pending verification bookings can be rejected (current status: %)',
      v_booking.status
      using errcode = '22023';
  end if;

  update public.bookings
     set status = 'rejected',
         rejection_reason = 'This Transfer Slip was already used for another booking',
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  v_new_booked_seats := greatest(0, v_session.booked_seats - v_booking.seat_count);

  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when status = 'full' and not host_marked_full
             and v_new_booked_seats < capacity then 'open'
           else status
         end,
         updated_at = now()
   where id = v_session.id;

  return v_booking;
end;
$$;

revoke all on function public.system_reject_duplicate_slip(uuid, uuid) from public, anon, authenticated;
grant execute on function public.system_reject_duplicate_slip(uuid, uuid) to service_role;
