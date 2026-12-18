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

  -- One live (confirmed or checked in) free Booking per Guest per Session: a repeat request returns it and takes no Seats.
  select b.*
    into v_booking
    from public.bookings b
   where b.session_id = p_session_id
     and b.guest_user_id = v_user_id
     and b.status in ('confirmed', 'checked_in')
   order by b.created_at
   limit 1;

  if found then
    return v_booking;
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
