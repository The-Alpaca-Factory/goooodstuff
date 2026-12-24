-- Booking rules the database now holds: #692, #694, #695, #697, #699 and #701.
-- Signatures and grants are unchanged (create or replace), so the live frontend keeps working.

-- Package Option ids and quantities, in one order, to compare two orders (#694).
create or replace function public.booking_option_quantities(p_options jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select coalesce(
           jsonb_agg(jsonb_build_array(trim(o ->> 'id'), o -> 'quantity') order by trim(o ->> 'id')),
           '[]'::jsonb
         )
    from jsonb_array_elements(coalesce(p_options, '[]'::jsonb)) as o
$$;

revoke all on function public.booking_option_quantities(jsonb) from public, anon, authenticated;

create or replace function public.create_free_booking(
  p_session_id uuid,
  p_adults integer,
  p_youths integer,
  p_guest_name text,
  p_guest_contact text,
  p_guest_note text default null,
  p_selected_options jsonb default null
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
  v_subtotal integer := 0;
  v_guest_name text := trim(coalesce(p_guest_name, ''));
  v_guest_contact text := trim(coalesce(p_guest_contact, ''));
  v_guest_note text := nullif(trim(coalesce(p_guest_note, '')), '');
  v_session record;
  v_resolved record;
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

  -- #701: a long name from the profile is cut, not refused
  if char_length(v_guest_name) > 100 and exists (
    select 1
      from public.profiles p
     where p.id = v_user_id
       and v_guest_name in (trim(p.display_name), trim(p.email))
  ) then
    v_guest_name := left(v_guest_name, 100);
  end if;

  -- Lock the target Session row exclusively to serialize concurrent seat claims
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
    l.pricing_options,
    l.youth_allowed,
    l.cancellation_policy,
    st.owner_id,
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

  if v_session.owner_id = v_user_id then
    raise exception 'You cannot book your own listing'
      using errcode = '42501';
  end if;

  -- One live free Booking per Guest per Session: an identical repeat returns it and takes no Seats (#480, #694).
  select b.*
    into v_booking
    from public.bookings b
   where b.session_id = p_session_id
     and b.guest_user_id = v_user_id
     and b.payment_method = 'free'
     and b.status in ('confirmed', 'checked_in')
   order by b.created_at
   limit 1;

  if found then
    -- A package order sets its own Seats, so only the packages are compared then
    if public.booking_option_quantities(p_selected_options)
         <> public.booking_option_quantities(v_booking.selected_options)
       or (not v_has_selected_options
           and (v_adults, v_youths) <> (v_booking.adults, v_booking.youths)) then
      raise exception 'You already have a free booking for this session'
        using errcode = '23505';
    end if;
    return v_booking;
  end if;

  if v_session.listing_status <> 'published' then
    raise exception 'This listing is not currently open for bookings'
      using errcode = '22023';
  end if;

  if not v_has_selected_options
     and jsonb_typeof(v_session.pricing_options) = 'array'
     and v_session.pricing_options <> '[]'::jsonb then
    raise exception 'Please select at least one package option.'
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

    if v_seats < 1 then
      raise exception 'At least one guest seat is required'
        using errcode = '22023';
    end if;

    if v_subtotal <> 0 then
      raise exception 'Paid listings (price > 0) require PromptPay checkout'
        using errcode = '22023';
    end if;
  elsif v_session.listing_price <> 0 then
    raise exception 'Paid listings (price > 0) require PromptPay checkout'
      using errcode = '22023';
  elsif v_youths > 0 and not v_session.youth_allowed then
    raise exception 'This listing does not allow youth guests'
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

  if v_session.booked_seats + v_seats > v_session.capacity then
    raise exception 'Not enough seats left for this session (% remaining)',
      greatest(0, v_session.capacity - v_session.booked_seats)
      using errcode = 'P0001';
  end if;

  v_new_booked_seats := v_session.booked_seats + v_seats;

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
    0,
    0,
    0,
    0,
    v_selected_options,
    v_session.cancellation_policy,
    'free',
    false,
    'confirmed'
  )
  returning * into v_booking;

  update public.profiles
     set contact_phone_or_line = v_guest_contact
   where id = v_user_id
     and (contact_phone_or_line is null or trim(contact_phone_or_line) = '');

  return v_booking;
end;
$$;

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

  -- #701: a long name from the profile is cut, not refused
  if char_length(v_guest_name) > 100 and exists (
    select 1
      from public.profiles p
     where p.id = v_user_id
       and v_guest_name in (trim(p.display_name), trim(p.email))
  ) then
    v_guest_name := left(v_guest_name, 100);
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
    st.owner_id,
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

  if v_session.owner_id = v_user_id then
    raise exception 'You cannot book your own listing'
      using errcode = '42501';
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

  if not v_has_selected_options
     and jsonb_typeof(v_session.pricing_options) = 'array'
     and v_session.pricing_options <> '[]'::jsonb then
    raise exception 'Please select at least one package option.'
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

  if not exists (
    select 1
      from storage.objects o
     where o.bucket_id = 'transfer-slips'
       and o.name = v_slip_path
  ) then
    raise exception 'Your Transfer Slip was not uploaded. Please choose it again.'
      using errcode = '22023';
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

  if not exists (
    select 1
      from storage.objects o
     where o.bucket_id = 'transfer-slips'
       and o.name = v_path
  ) then
    raise exception 'Your Transfer Slip was not uploaded. Please choose it again.'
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

create or replace function public.host_check_in_booking(
  p_booking_id uuid
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_booking public.bookings;
begin
  if v_user_id is null then
    raise exception 'Authentication required to check in guests'
      using errcode = '42501';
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

  select s.owner_id
    into v_owner_id
    from public.studios s
   where s.id = v_booking.studio_id;

  if v_owner_id is distinct from v_user_id then
    raise exception 'Forbidden: only the owning studio host can check in guests'
      using errcode = '42501';
  end if;

  if v_booking.status <> 'confirmed' then
    raise exception 'Only confirmed bookings can be checked in (current status: %)',
      v_booking.status
      using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.sessions s
     where s.id = v_booking.session_id
       and s.starts_at > now() + interval '12 hours'
  ) then
    raise exception 'Check-in opens 12 hours before the Session starts'
      using errcode = '22023';
  end if;

  update public.bookings
     set status = 'checked_in',
         checked_in_at = now(),
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

create or replace function public.submit_listing_review(
  p_listing_id uuid,
  p_rating integer,
  p_comment text default ''
)
returns public.reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_comment text := trim(coalesce(p_comment, ''));
  v_booking_id uuid;
  v_reviewer_name text;
  v_review public.reviews;
begin
  if v_user_id is null then
    raise exception 'Authentication required to submit a review'
      using errcode = '42501';
  end if;

  if p_listing_id is null then
    raise exception 'Listing ID is required'
      using errcode = '22023';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5 stars'
      using errcode = '22023';
  end if;

  if char_length(v_comment) > 2000 then
    raise exception 'Review comment must be 2000 characters or fewer'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
      from public.listings l
     where l.id = p_listing_id
  ) then
    raise exception 'Listing not found'
      using errcode = 'P0002';
  end if;

  if exists (
    select 1
      from public.listings l
      join public.studios st on st.id = l.studio_id
     where l.id = p_listing_id
       and st.owner_id = v_user_id
  ) then
    raise exception 'You cannot review your own listing'
      using errcode = '42501';
  end if;

  -- Enforce at most 1 Review per User per Listing (backed by uq_reviews_listing_user)
  if exists (
    select 1
      from public.reviews r
     where r.listing_id = p_listing_id
       and r.user_id = v_user_id
  ) then
    raise exception 'You have already reviewed this listing'
      using errcode = '23505';
  end if;

  -- Verify real attendance: Guest holds a Booking for this Listing that is Checked In for a started Session
  -- OR Confirmed with a Session end timestamp in the past.
  select b.id
    into v_booking_id
    from public.bookings b
    join public.sessions s on s.id = b.session_id
   where b.listing_id = p_listing_id
     and b.guest_user_id = v_user_id
     and (
       (b.status = 'checked_in' and s.starts_at <= now())
       or (b.status = 'confirmed' and s.ends_at <= now())
     )
   order by
     case when b.status = 'checked_in' then 0 else 1 end,
     coalesce(b.checked_in_at, s.ends_at) desc,
     b.created_at desc
   limit 1;

  if v_booking_id is null then
    raise exception 'Only verified guests who have checked in or completed a confirmed session can review this listing'
      using errcode = '42501';
  end if;

  -- Snapshot reviewer_name from profiles.display_name (fallback 'Guest')
  select coalesce(
           nullif(trim(p.display_name), ''),
           'Guest'
         )
    into v_reviewer_name
    from public.profiles p
   where p.id = v_user_id;

  v_reviewer_name := coalesce(nullif(trim(v_reviewer_name), ''), 'Guest');

  insert into public.reviews (
    listing_id,
    booking_id,
    user_id,
    reviewer_name,
    rating,
    comment
  )
  values (
    p_listing_id,
    v_booking_id,
    v_user_id,
    v_reviewer_name,
    p_rating,
    v_comment
  )
  returning * into v_review;

  return v_review;
end;
$$;

-- #701: a trigger, so an old Booking over a limit can still change status.
create or replace function public.check_booking_guest_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (tg_op = 'INSERT' or new.guest_name is distinct from old.guest_name)
     and char_length(new.guest_name) > 100 then
    raise exception 'Guest name must be 100 characters or fewer'
      using errcode = '23514';
  end if;

  if tg_op = 'INSERT' or new.guest_contact is distinct from old.guest_contact then
    if char_length(new.guest_contact) > 100 then
      raise exception 'Guest contact must be 100 characters or fewer'
        using errcode = '23514';
    end if;
    -- The ICU collation knows letters and digits of every script, whatever the database locale is
    if new.guest_contact <> '' and new.guest_contact !~ ('[[:alnum:]]' collate "und-x-icu") then
      raise exception 'Guest contact must include a letter or a number'
        using errcode = '23514';
    end if;
  end if;

  if (tg_op = 'INSERT' or new.guest_note is distinct from old.guest_note)
     and char_length(new.guest_note) > 280 then
    raise exception 'Guest note must be 280 characters or fewer'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.check_booking_guest_fields() from public, anon, authenticated;

drop trigger if exists check_booking_guest_fields on public.bookings;
create trigger check_booking_guest_fields
  before insert or update of guest_name, guest_contact, guest_note on public.bookings
  for each row execute function public.check_booking_guest_fields();
