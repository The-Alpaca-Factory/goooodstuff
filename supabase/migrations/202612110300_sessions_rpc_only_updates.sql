-- #221: Hosts update sessions only through host_update_session, so they cannot rewrite booked_seats or move times unchecked.
-- The function becomes security definer, because without sessions_update_own an invoker function can no longer update the row.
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

  if p_status is not null then
    v_next_status := p_status;
  elsif v_session.status = 'cancelled' then
    v_next_status := 'cancelled';
  elsif v_session.booked_seats >= p_capacity then
    v_next_status := 'full';
  else
    v_next_status := 'open';
  end if;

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

revoke all on function public.host_update_session(uuid, integer, timestamptz, timestamptz, text) from public;
revoke all on function public.host_update_session(uuid, integer, timestamptz, timestamptz, text) from anon;
grant execute on function public.host_update_session(uuid, integer, timestamptz, timestamptz, text)
  to authenticated;

drop policy if exists sessions_update_own on public.sessions;
