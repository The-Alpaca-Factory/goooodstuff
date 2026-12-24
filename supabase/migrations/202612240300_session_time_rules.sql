-- #289: a Cancelled or booked Session keeps its times, no Session moves into the past, and a Cancelled one stays Cancelled.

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

  if p_status is not null and p_status not in ('open', 'full', 'cancelled') then
    raise exception 'Unknown Session status'
      using errcode = '22023';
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

  -- The live Listing form sends both times on every save, so only a different time is a change
  if v_next_starts is distinct from v_session.starts_at
    or v_next_ends is distinct from v_session.ends_at then
    -- A Session Cancellation sets booked_seats to 0 and leaves a Checked In Booking, which a moved start opens to a Review
    if v_session.status = 'cancelled' then
      raise exception 'Cannot change the time of a Cancelled Session'
        using errcode = '23514';
    end if;
    if v_session.booked_seats > 0 or exists (
      select 1 from public.bookings
       where session_id = p_session_id
         and status in ('pending_verification', 'confirmed', 'checked_in')
    ) then
      raise exception 'Cannot change the time of a Session with booked seats'
        using errcode = '23514';
    end if;
    -- A review opens when the Session ends
    if v_next_ends <= now() then
      raise exception 'A Session cannot be moved to end in the past'
        using errcode = '23514';
    end if;
  end if;

  -- The live frontend still sends Open or Full from a stale read, so only Cancelled is taken from the caller, and it stays
  v_next_status := case
    when v_session.status = 'cancelled' or p_status = 'cancelled' then 'cancelled'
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
