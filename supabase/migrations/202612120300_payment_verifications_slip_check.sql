-- #320: Slip Check. A Worker queue job checks each paid Transfer Slip with a payment provider
-- (Slip2Go now, the payment gateway in phase 2) and records the result here.
-- Additive only: a new table, a new nullable column and new RPCs, so the live frontend keeps working.

alter table public.bookings
  add column if not exists slip_replaced_at timestamptz;

create table if not exists public.payment_verifications (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  provider text not null,
  status text not null
    check (status in ('passed', 'mismatch', 'not_found', 'fraud', 'duplicate', 'unchecked', 'needs_host_review')),
  reason text,
  provider_ref text,
  amount numeric(12, 2),
  raw_code text,
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_payment_verifications_booking
  on public.payment_verifications (booking_id, created_at desc);

create index if not exists idx_payment_verifications_provider_ref
  on public.payment_verifications (provider_ref)
  where provider_ref is not null;

-- One bank transaction can confirm one Booking, even if two jobs race.
create unique index if not exists uq_payment_verifications_passed_ref
  on public.payment_verifications (provider_ref)
  where status = 'passed';

alter table public.payment_verifications enable row level security;

drop policy if exists payment_verifications_select on public.payment_verifications;
create policy payment_verifications_select
  on public.payment_verifications
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.bookings b
      where b.id = payment_verifications.booking_id
        and (
          b.guest_user_id = (select auth.uid())
          or exists (
            select 1
            from public.studios s
            where s.id = b.studio_id
              and s.owner_id = (select auth.uid())
          )
        )
    )
  );

-- No insert, update or delete policy: only the Worker queue job writes, with the service role.
revoke all on table public.payment_verifications from anon, authenticated;
grant select on table public.payment_verifications to authenticated;
grant all on table public.payment_verifications to service_role;

-- Another active Booking already holds this bank transaction.
create or replace function public.slip_ref_active_elsewhere(
  p_provider_ref text,
  p_except_booking_id uuid default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.payment_verifications pv
      join public.bookings b on b.id = pv.booking_id
     where pv.provider_ref = nullif(trim(coalesce(p_provider_ref, '')), '')
       and pv.status <> 'duplicate'
       and b.status in ('pending_verification', 'confirmed', 'checked_in')
       and (p_except_booking_id is null or b.id <> p_except_booking_id)
  );
$$;

revoke all on function public.slip_ref_active_elsewhere(text, uuid) from public, anon, authenticated;
grant execute on function public.slip_ref_active_elsewhere(text, uuid) to service_role;

-- Browser pre-check: only a boolean, so a Guest learns nothing else about other Bookings.
create or replace function public.slip_ref_in_use(p_trans_ref text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  return public.slip_ref_active_elsewhere(p_trans_ref, null);
end;
$$;

revoke all on function public.slip_ref_in_use(text) from public, anon;
grant execute on function public.slip_ref_in_use(text) to authenticated;

-- System job: a passed Slip Check confirms the Booking. Same transition as host_approve_booking;
-- the Ticket code was issued at booking time, so the Ticket is unlocked by the status change.
create or replace function public.system_confirm_booking(
  p_booking_id uuid,
  p_verification_id uuid
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking public.bookings;
  v_verification public.payment_verifications;
begin
  select pv.*
    into v_verification
    from public.payment_verifications pv
   where pv.id = p_verification_id
     and pv.booking_id = p_booking_id;

  if not found or v_verification.status <> 'passed' then
    raise exception 'A passed verification for this booking is required'
      using errcode = '22023';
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

  if v_booking.status <> 'pending_verification' then
    raise exception 'Only pending verification bookings can be confirmed (current status: %)',
      v_booking.status
      using errcode = '22023';
  end if;

  update public.bookings
     set status = 'confirmed',
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

revoke all on function public.system_confirm_booking(uuid, uuid) from public, anon, authenticated;
grant execute on function public.system_confirm_booking(uuid, uuid) to service_role;

-- System job: the one auto-reject. Same transition and seat release as host_reject_booking.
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
           when status = 'full' and v_new_booked_seats < capacity then 'open'
           else status
         end,
         updated_at = now()
   where id = v_session.id;

  return v_booking;
end;
$$;

revoke all on function public.system_reject_duplicate_slip(uuid, uuid) from public, anon, authenticated;
grant execute on function public.system_reject_duplicate_slip(uuid, uuid) to service_role;

-- Guest replaces the Transfer Slip once, after a failed Slip Check. The Seat Hold stays.
create or replace function public.guest_replace_transfer_slip(
  p_booking_id uuid,
  p_new_path text
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_path text := trim(coalesce(p_new_path, ''));
  v_booking public.bookings;
  v_latest_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required to replace a Transfer Slip'
      using errcode = '42501';
  end if;

  if v_path = '' then
    raise exception 'A Transfer Slip upload is required'
      using errcode = '22023';
  end if;

  if left(v_path, length(v_user_id::text) + 1) <> v_user_id::text || '/' then
    raise exception 'Transfer Slip must be uploaded to your own private folder'
      using errcode = '42501';
  end if;

  select b.*
    into v_booking
    from public.bookings b
   where b.id = p_booking_id
   for update;

  if not found or v_booking.guest_user_id is distinct from v_user_id then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_booking.status <> 'pending_verification' then
    raise exception 'Only a booking awaiting verification can get a new Transfer Slip (current status: %)',
      v_booking.status
      using errcode = '22023';
  end if;

  if v_booking.slip_replaced_at is not null then
    raise exception 'The Transfer Slip was already replaced once'
      using errcode = '22023';
  end if;

  select pv.status
    into v_latest_status
    from public.payment_verifications pv
   where pv.booking_id = p_booking_id
   order by pv.created_at desc
   limit 1;

  if v_latest_status is null or v_latest_status not in ('mismatch', 'not_found', 'fraud') then
    raise exception 'The Transfer Slip can be replaced only after a failed slip check'
      using errcode = '22023';
  end if;

  update public.bookings
     set transfer_slip_path = v_path,
         slip_replaced_at = now(),
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

revoke all on function public.guest_replace_transfer_slip(uuid, text) from public, anon;
grant execute on function public.guest_replace_transfer_slip(uuid, text) to authenticated;
