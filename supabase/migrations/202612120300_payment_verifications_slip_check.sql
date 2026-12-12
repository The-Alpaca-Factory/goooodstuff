-- #320: Slip Check. A Worker queue job checks each paid Transfer Slip with a payment provider
-- (Slip2Go now, the payment gateway in phase 2) and records the result here.
-- Additive only: a new table, a new nullable column and new RPCs, so the live frontend keeps working.

alter table public.bookings
  add column if not exists slip_replaced_at timestamptz;

-- The bank reference the browser read from the slip QR. Untrusted: a Guest can send any value, so it can
-- only push another Booking to Host review, never confirm or reject one.
alter table public.bookings
  add column if not exists transfer_slip_ref_hint text;

-- Set once per slip by claim_slip_check, so two requests cannot queue two Slip2Go checks.
alter table public.bookings
  add column if not exists slip_check_requested_at timestamptz;

-- The queue message that owns the Slip2Go call of the current slip: no other message may call it.
alter table public.bookings
  add column if not exists slip_check_job_id text;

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
       and pv.status = 'passed'
       and b.status in ('pending_verification', 'confirmed', 'checked_in')
       and (p_except_booking_id is null or b.id <> p_except_booking_id)
  );
$$;

revoke all on function public.slip_ref_active_elsewhere(text, uuid) from public, anon, authenticated;
grant execute on function public.slip_ref_active_elsewhere(text, uuid) to service_role;

-- 'active': a PASSED check holds this reference on another pending, confirmed or checked-in Booking (the only auto-reject).
-- A failed check also stores the reference, so a stolen slip photo must never get a victim's Booking rejected.
-- 'other': any other row with this reference sits on another Booking (failed check, or a cancelled, refunded or rejected Booking).
-- 'hint': another Booking claims this reference in its untrusted browser hint.
create or replace function public.slip_ref_conflict(
  p_provider_ref text,
  p_except_booking_id uuid default null
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ref text := nullif(trim(coalesce(p_provider_ref, '')), '');
begin
  if v_ref is null then
    return 'none';
  end if;

  if exists (
    select 1
      from public.payment_verifications pv
      join public.bookings b on b.id = pv.booking_id
     where pv.provider_ref = v_ref
       and pv.status = 'passed'
       and b.status in ('pending_verification', 'confirmed', 'checked_in')
       and (p_except_booking_id is null or b.id <> p_except_booking_id)
  ) then
    return 'active';
  end if;

  if exists (
    select 1
      from public.payment_verifications pv
     where pv.provider_ref = v_ref
       and (p_except_booking_id is null or pv.booking_id <> p_except_booking_id)
  ) then
    return 'other';
  end if;

  if exists (
    select 1
      from public.bookings b
     where b.transfer_slip_ref_hint = v_ref
       and (p_except_booking_id is null or b.id <> p_except_booking_id)
  ) then
    return 'hint';
  end if;

  return 'none';
end;
$$;

revoke all on function public.slip_ref_conflict(text, uuid) from public, anon, authenticated;
grant execute on function public.slip_ref_conflict(text, uuid) to service_role;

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

  if public.slip_ref_conflict(v_verification.provider_ref, p_booking_id) <> 'none' then
    raise exception 'This bank reference is linked to another booking: the Host must review it'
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

-- System job: one queue message per slip may call the provider. A retry of the same message passes.
create or replace function public.system_start_slip_check(
  p_booking_id uuid,
  p_job_id text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if nullif(trim(coalesce(p_job_id, '')), '') is null then
    return false;
  end if;

  update public.bookings
     set slip_check_job_id = p_job_id
   where id = p_booking_id
     and (slip_check_job_id is null or slip_check_job_id = p_job_id)
  returning id into v_owner;

  return v_owner is not null;
end;
$$;

revoke all on function public.system_start_slip_check(uuid, text) from public, anon, authenticated;
grant execute on function public.system_start_slip_check(uuid, text) to service_role;

-- The Guest of a pending Booking claims the one Slip Check of the current slip. True only for the caller that set it.
-- A claim can be taken again only after 10 minutes with no result (a failed enqueue); never once a result exists.
create or replace function public.claim_slip_check(p_booking_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_claimed uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  update public.bookings
     set slip_check_requested_at = now()
   where id = p_booking_id
     and guest_user_id = v_user_id
     and status = 'pending_verification'
     and (
       slip_check_requested_at is null
       -- Stale: the job was never queued, and no result exists. Once any result exists the claim is final.
       or (
         slip_check_requested_at < now() - interval '10 minutes'
         and not exists (
           select 1
             from public.payment_verifications pv
            where pv.booking_id = bookings.id
              and pv.created_at >= bookings.slip_check_requested_at
         )
       )
     )
  returning id into v_claimed;

  return v_claimed is not null;
end;
$$;

revoke all on function public.claim_slip_check(uuid) from public, anon;
grant execute on function public.claim_slip_check(uuid) to authenticated;

-- Guest replaces the Transfer Slip once, after a failed Slip Check. The Seat Hold stays.
create or replace function public.guest_replace_transfer_slip(
  p_booking_id uuid,
  p_new_path text,
  p_ref_hint text default null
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

  if v_path !~ ('^' || v_user_id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]*$')
     or position('..' in v_path) > 0 then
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
         transfer_slip_ref_hint = nullif(left(trim(coalesce(p_ref_hint, '')), 100), ''),
         slip_replaced_at = now(),
         slip_check_requested_at = null,
         slip_check_job_id = null,
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

revoke all on function public.guest_replace_transfer_slip(uuid, text, text) from public, anon;
grant execute on function public.guest_replace_transfer_slip(uuid, text, text) to authenticated;

-- Same own-folder rule for the first slip, now without path tricks such as <uid>/../<other uid>/x.jpg.
-- The signature only gains an optional last parameter, so the live frontend keeps working.
drop function if exists public.create_paid_booking(uuid, integer, integer, text, text, text, text);
drop function if exists public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb);

create or replace function public.create_paid_booking(
  p_session_id uuid,
  p_adults integer,
  p_youths integer,
  p_guest_name text,
  p_guest_contact text,
  p_transfer_slip_path text,
  p_guest_note text default null,
  p_selected_options jsonb default null,
  p_transfer_slip_ref_hint text default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_adults integer := coalesce(p_adults, 0);
  v_youths integer := coalesce(p_youths, 0);
  v_seats integer := v_adults + v_youths;
  v_has_selected_options boolean := false;
  v_selected_options jsonb := '[]'::jsonb;
  v_guest_name text := trim(coalesce(p_guest_name, ''));
  v_guest_contact text := trim(coalesce(p_guest_contact, ''));
  v_guest_note text := nullif(trim(coalesce(p_guest_note, '')), '');
  v_slip_path text := trim(coalesce(p_transfer_slip_path, ''));
  v_session record;
  v_resolved record;
  v_effective_qr_url text;
  v_unit_price integer;
  v_youth_price integer;
  v_subtotal integer;
  v_new_booked_seats integer;
  v_ticket_code text;
  v_booking public.bookings;
begin
  if v_user_id is null then
    raise exception 'Authentication required to create a booking'
      using errcode = '42501';
  end if;

  perform public.assert_booking_rate_limit(v_user_id);

  if p_selected_options is not null then
    if jsonb_typeof(p_selected_options) <> 'array' then
      raise exception 'Selected options must be a JSON array'
        using errcode = '22023';
    end if;
    v_has_selected_options := jsonb_array_length(p_selected_options) > 0;
  end if;

  if not v_has_selected_options and (v_adults < 0 or v_youths < 0 or v_seats < 1) then
    raise exception 'At least one guest seat is required'
      using errcode = '22023';
  end if;

  if v_guest_contact = '' then
    raise exception 'Guest phone number or LINE ID is required'
      using errcode = '22023';
  end if;

  if v_slip_path = '' then
    raise exception 'A Transfer Slip upload is required'
      using errcode = '22023';
  end if;

  if v_slip_path !~ ('^' || v_user_id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]*$')
     or position('..' in v_slip_path) > 0 then
    raise exception 'Transfer Slip must be uploaded to your own private folder'
      using errcode = '42501';
  end if;

  if v_guest_name = '' then
    select coalesce(
             nullif(trim(p.display_name), ''),
             nullif(trim(p.email), ''),
             'Guest'
           )
      into v_guest_name
      from public.profiles p
     where p.id = v_user_id;

    v_guest_name := coalesce(nullif(trim(v_guest_name), ''), 'Guest');
  end if;

  -- Lock the target Session row exclusively to serialize concurrent Seat Holds
  select
    s.id as session_id,
    s.listing_id,
    s.starts_at,
    s.capacity,
    s.booked_seats,
    s.status as session_status,
    l.studio_id,
    l.status as listing_status,
    l.price as listing_price,
    l.youth_allowed,
    l.youth_price as listing_youth_price,
    l.pricing_options,
    l.promptpay_qr_url,
    l.cancellation_policy,
    st.verification_status,
    st.default_promptpay_qr_url
  into v_session
  from public.sessions s
  join public.listings l on l.id = s.listing_id
  join public.studios st on st.id = l.studio_id
  where s.id = p_session_id
  for update of s;

  if not found then
    raise exception 'Session not found'
      using errcode = 'P0002';
  end if;

  if v_session.verification_status <> 'approved' then
    raise exception 'This studio is not verified for public bookings'
      using errcode = '42501';
  end if;

  if v_session.listing_status <> 'published' then
    raise exception 'This listing is not currently open for bookings'
      using errcode = '22023';
  end if;

  if v_has_selected_options then
    select r.selected_options, r.total_seats, r.subtotal
      into v_resolved
      from public.resolve_booking_selected_options(p_selected_options, v_session.pricing_options) r;

    v_selected_options := v_resolved.selected_options;
    v_seats := v_resolved.total_seats;
    v_subtotal := v_resolved.subtotal;
    v_adults := v_seats;
    v_youths := 0;
    v_unit_price := v_session.listing_price;
    v_youth_price := 0;

    if v_seats < 1 then
      raise exception 'At least one guest seat is required'
        using errcode = '22023';
    end if;

    if v_subtotal <= 0 then
      raise exception 'Free listings (price = 0) do not use PromptPay checkout'
        using errcode = '22023';
    end if;
  else
    if v_session.listing_price <= 0 then
      raise exception 'Free listings (price = 0) do not use PromptPay checkout'
        using errcode = '22023';
    end if;

    if v_youths > 0 and not v_session.youth_allowed then
      raise exception 'This listing does not allow youth guests'
        using errcode = '22023';
    end if;

    -- Server-side THB pricing (never trust client totals)
    v_unit_price := v_session.listing_price;
    v_youth_price := case
      when v_session.youth_allowed then v_session.listing_youth_price
      else 0
    end;
    v_subtotal := v_adults * v_unit_price + v_youths * v_youth_price;
  end if;

  v_effective_qr_url := coalesce(
    nullif(trim(v_session.promptpay_qr_url), ''),
    nullif(trim(v_session.default_promptpay_qr_url), '')
  );

  if v_effective_qr_url is null then
    raise exception 'This host has not set up a Static PromptPay QR'
      using errcode = '22023';
  end if;

  if v_session.session_status <> 'open' then
    raise exception 'This session is sold out or no longer open'
      using errcode = 'P0001';
  end if;

  if v_session.starts_at <= now() then
    raise exception 'This session has already started'
      using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.bookings b
     where b.session_id = p_session_id
       and b.guest_user_id = v_user_id
       and b.status = 'pending_verification'
  ) then
    raise exception 'You already have a booking awaiting host verification for this session'
      using errcode = '23505';
  end if;

  if v_session.booked_seats + v_seats > v_session.capacity then
    raise exception 'Not enough seats left for this session (% remaining)',
      greatest(0, v_session.capacity - v_session.booked_seats)
      using errcode = 'P0001';
  end if;

  v_new_booked_seats := v_session.booked_seats + v_seats;

  -- Immediate Seat Hold (no timer-based expiry — ADR 0003)
  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when v_new_booked_seats >= capacity then 'full'
           else status
         end
   where id = p_session_id;

  v_ticket_code := public.generate_ticket_code();

  insert into public.bookings (
    ticket_code,
    session_id,
    listing_id,
    studio_id,
    guest_user_id,
    guest_name,
    guest_contact,
    guest_note,
    adults,
    youths,
    unit_price_snapshot,
    youth_price_snapshot,
    subtotal,
    total,
    selected_options,
    cancellation_policy_snapshot,
    payment_method,
    transfer_slip_path,
    transfer_slip_ref_hint,
    is_walk_in,
    status
  )
  values (
    v_ticket_code,
    p_session_id,
    v_session.listing_id,
    v_session.studio_id,
    v_user_id,
    v_guest_name,
    v_guest_contact,
    v_guest_note,
    v_adults,
    v_youths,
    v_unit_price,
    v_youth_price,
    v_subtotal,
    v_subtotal,
    v_selected_options,
    v_session.cancellation_policy,
    'promptpay',
    v_slip_path,
    nullif(left(trim(coalesce(p_transfer_slip_ref_hint, '')), 100), ''),
    false,
    'pending_verification'
  )
  returning * into v_booking;

  update public.profiles
     set contact_phone_or_line = v_guest_contact
   where id = v_user_id
     and (contact_phone_or_line is null or trim(contact_phone_or_line) = '');

  return v_booking;
end;
$$;

revoke all on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb, text) to authenticated;

