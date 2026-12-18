-- #387: a Booking keeps a copy of the PromptPay Target it was made against, and Slip Check reads only that copy.
-- The copy has its own table, not columns on bookings: many RPCs return whole bookings rows to Guests and Hosts,
-- and a Target can be a national ID. Only the service role (the Worker) can read it, and no one can change it.
-- Additive: a new table, a backfill and the same create_paid_booking signature, so the live frontend keeps working.

create table if not exists public.booking_promptpay_targets (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  target_type text not null,
  target text not null,
  created_at timestamptz not null default now(),
  constraint booking_promptpay_targets_valid check (
    (target_type = 'phone' and target ~ '^0[0-9]{9}$')
    or (target_type = 'national_id' and target ~ '^[0-9]{13}$')
    or (target_type = 'ewallet' and target ~ '^[0-9]{15}$')
    or (target_type = 'biller' and length(target) between 1 and 20)
  )
);

comment on table public.booking_promptpay_targets is
  'The PromptPay Target a paid Booking was made against (#387). No row means the QR had no readable Target. Service role read only; immutable.';

-- RLS on with no policy: Guests and Hosts read nothing even if a grant is added later
alter table public.booking_promptpay_targets enable row level security;

revoke all on table public.booking_promptpay_targets from public, anon, authenticated, service_role;
grant select on table public.booking_promptpay_targets to service_role;

create or replace function public.refuse_booking_promptpay_target_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'A Booking PromptPay Target cannot be changed'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_booking_promptpay_targets_immutable on public.booking_promptpay_targets;
create trigger trg_booking_promptpay_targets_immutable
  before update on public.booking_promptpay_targets
  for each row execute function public.refuse_booking_promptpay_target_update();

-- Bookings still waiting for Slip Check get today's Target; every other Booking has no copy and is never checked again.
-- A function so the integration tests can run the same backfill; safe to run twice.
create or replace function public.backfill_booking_promptpay_targets()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into public.booking_promptpay_targets (booking_id, target_type, target)
  select b.id, d.dest->>'target_type', d.dest->>'target'
    from public.bookings b
    join public.listings l on l.id = b.listing_id
    cross join lateral (select public.listing_payment_destination(l) as dest) d
   where b.status = 'pending_verification'
     and b.payment_method = 'promptpay'
     and d.dest->>'target_type' is not null
     and d.dest->>'target' is not null
  on conflict (booking_id) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.backfill_booking_promptpay_targets() from public, anon, authenticated;
grant execute on function public.backfill_booking_promptpay_targets() to service_role;

select public.backfill_booking_promptpay_targets();

-- create_paid_booking from 202612180100, plus the copy after the insert. Every other rule is unchanged.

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

  v_effective_qr_url := v_session.payment_destination->>'qr_url';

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

  -- #387: Slip Check checks the slip against the Target the Guest was shown, not the QR in place at check time
  if v_session.payment_destination->>'target_type' is not null
     and v_session.payment_destination->>'target' is not null then
    insert into public.booking_promptpay_targets (booking_id, target_type, target)
    values (
      v_booking.id,
      v_session.payment_destination->>'target_type',
      v_session.payment_destination->>'target'
    );
  end if;

  update public.profiles
     set contact_phone_or_line = v_guest_contact
   where id = v_user_id
     and (contact_phone_or_line is null or trim(contact_phone_or_line) = '');

  return v_booking;
end;
$$;

revoke all on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb, text) from public, anon;
grant execute on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb, text) to authenticated;
