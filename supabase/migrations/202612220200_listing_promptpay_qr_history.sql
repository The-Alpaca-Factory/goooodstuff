-- #609: a private history of each Listing's Static PromptPay QRs. A paid Booking may name a previous one;
-- the Host then always reviews it. Additive, and create_paid_booking only gains an optional last parameter.

create table if not exists public.listing_promptpay_qrs (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings(id) on delete cascade,
  qr_url text not null,
  target_type text,
  target text,
  created_at timestamptz not null default now()
);

-- md5 keeps a long URL inside the btree row limit
create unique index if not exists uq_listing_promptpay_qrs_destination
  on public.listing_promptpay_qrs (listing_id, md5(qr_url), target_type, target) nulls not distinct;

comment on table public.listing_promptpay_qrs is
  'Every effective Static PromptPay QR and PromptPay Target a Listing has used (#609). Written by the database only; a Target can be a national ID.';

-- RLS on with no policy: clients read nothing even if a grant is added later
alter table public.listing_promptpay_qrs enable row level security;

revoke all on table public.listing_promptpay_qrs from public, anon, authenticated, service_role;
grant select on table public.listing_promptpay_qrs to service_role;

alter table public.bookings
  add column if not exists paid_to_previous_qr boolean not null default false;

comment on column public.bookings.paid_to_previous_qr is
  'The QR was already a previous one when the Booking was made (#609). Slip Check never confirms such a Booking.';

-- Also the backfill; safe to run twice
create or replace function public.record_listing_promptpay_qr(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Waits for a Studio default change in flight, so the fallback read below is the committed one
  perform 1
     from public.studios st
     join public.listings l on l.studio_id = st.id
    where l.id = p_listing_id
      for share of st;

  insert into public.listing_promptpay_qrs (listing_id, qr_url, target_type, target)
  select l.id, d.dest->>'qr_url', d.dest->>'target_type', d.dest->>'target'
    from public.listings l
    cross join lateral (select public.listing_payment_destination(l) as dest) d
   where l.id = p_listing_id
     and d.dest->>'qr_url' is not null
  on conflict do nothing;
end;
$$;

revoke all on function public.record_listing_promptpay_qr(uuid) from public, anon, authenticated;
grant execute on function public.record_listing_promptpay_qr(uuid) to service_role;

create or replace function public.record_listing_promptpay_qr_on_listing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.record_listing_promptpay_qr(new.id);
  return null;
end;
$$;

create or replace function public.record_listing_promptpay_qr_on_studio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.record_listing_promptpay_qr(l.id)
     from public.listings l
    where l.studio_id = new.id;
  return null;
end;
$$;

revoke all on function public.record_listing_promptpay_qr_on_listing() from public, anon, authenticated;
revoke all on function public.record_listing_promptpay_qr_on_studio() from public, anon, authenticated;

drop trigger if exists trg_listings_record_promptpay_qr on public.listings;
create trigger trg_listings_record_promptpay_qr
  after insert or update on public.listings
  for each row execute function public.record_listing_promptpay_qr_on_listing();

drop trigger if exists trg_studios_record_promptpay_qr on public.studios;
create trigger trg_studios_record_promptpay_qr
  after update on public.studios
  for each row
  when (
    old.default_promptpay_qr_url is distinct from new.default_promptpay_qr_url
    or old.default_promptpay_target_type is distinct from new.default_promptpay_target_type
    or old.default_promptpay_target is distinct from new.default_promptpay_target
  )
  execute function public.record_listing_promptpay_qr_on_studio();

select public.record_listing_promptpay_qr(id) from public.listings;

-- Computed column for the Listing payment details. It uses only the row's id, because a caller can send any row.
create or replace function public.listing_promptpay_qr_id(l public.listings)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select q.id
    from public.listings cur
    cross join lateral (select public.listing_payment_destination(cur) as dest) d
    join public.listing_promptpay_qrs q
      on q.listing_id = cur.id
     and q.qr_url = d.dest->>'qr_url'
     and q.target_type is not distinct from d.dest->>'target_type'
     and q.target is not distinct from d.dest->>'target'
   where cur.id = l.id;
$$;

revoke all on function public.listing_promptpay_qr_id(public.listings) from public;
grant execute on function public.listing_promptpay_qr_id(public.listings) to anon, authenticated, service_role;

-- create_paid_booking from 202612180200, plus the optional QR ID. The old signature goes, so PostgREST sees one function.

drop function if exists public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb, text);

create or replace function public.create_paid_booking(
  p_session_id uuid,
  p_adults integer,
  p_youths integer,
  p_guest_name text,
  p_guest_contact text,
  p_transfer_slip_path text,
  p_guest_note text default null,
  p_selected_options jsonb default null,
  p_transfer_slip_ref_hint text default null,
  p_promptpay_qr_id uuid default null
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
  v_qr public.listing_promptpay_qrs;
  v_previous_qr boolean := false;
  v_target_type text;
  v_target text;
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

  -- A QR swap waits for this Booking, so "current or previous QR" cannot change under it. Listing before Studio before Session.
  perform 1
     from public.listings l
     join public.sessions s on s.listing_id = l.id
    where s.id = p_session_id
      for share of l;
  perform 1
     from public.studios st
     join public.listings l on l.studio_id = st.id
     join public.sessions s on s.listing_id = l.id
    where s.id = p_session_id
      for share of st;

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
    public.listing_payment_destination(l) as payment_destination,
    l.cancellation_policy,
    st.verification_status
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

  -- Free Listing: 0 base price and no paid Package Option; a Free Listing never takes a paid booking
  if v_session.listing_price <= 0
     and not exists (
       select 1
         from jsonb_array_elements(
                case when jsonb_typeof(v_session.pricing_options) = 'array'
                     then v_session.pricing_options
                     else '[]'::jsonb end
              ) as opt
        where coalesce((opt ->> 'price')::numeric, 0) > 0
     ) then
    raise exception 'Free Listings do not use PromptPay checkout'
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

  v_target_type := v_session.payment_destination->>'target_type';
  v_target := v_session.payment_destination->>'target';

  if p_promptpay_qr_id is not null then
    select q.*
      into v_qr
      from public.listing_promptpay_qrs q
     where q.id = p_promptpay_qr_id
       and q.listing_id = v_session.listing_id;

    if not found then
      raise exception 'This PromptPay QR does not belong to this listing. Reload the page and try again.'
        using errcode = '22023';
    end if;

    v_previous_qr := (v_qr.qr_url, v_qr.target_type, v_qr.target)
      is distinct from (v_session.payment_destination->>'qr_url', v_target_type, v_target);
  end if;

  if v_previous_qr then
    v_target_type := v_qr.target_type;
    v_target := v_qr.target;
  elsif v_session.payment_destination->>'qr_url' is null then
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
    status,
    paid_to_previous_qr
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
    'pending_verification',
    v_previous_qr
  )
  returning * into v_booking;

  -- #387: Slip Check checks the slip against the Target the Guest was shown, not the QR in place at check time
  if v_target_type is not null and v_target is not null then
    insert into public.booking_promptpay_targets (booking_id, target_type, target)
    values (v_booking.id, v_target_type, v_target);
  end if;

  update public.profiles
     set contact_phone_or_line = v_guest_contact
   where id = v_user_id
     and (contact_phone_or_line is null or trim(contact_phone_or_line) = '');

  return v_booking;
end;
$$;

revoke all on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb, text, uuid) from public, anon;
grant execute on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb, text, uuid) to authenticated;

-- system_confirm_booking from 202612120300, plus the previous-QR refusal. A Host can still confirm by hand.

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

  if v_booking.paid_to_previous_qr then
    raise exception 'This booking was paid to a previous QR: the Host must review it'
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
