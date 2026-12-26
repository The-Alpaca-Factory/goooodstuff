-- #658: a Booking keeps its Session row, so removing a Session with ended Bookings marks it Cancelled.
create or replace function public.host_remove_session(p_session_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_session public.sessions;
begin
  if v_user_id is null then
    raise exception 'Session not found or access denied'
      using errcode = '42501';
  end if;

  -- Bookings and Walk-in Guests lock the Session first, so none can start until this commits
  select s.*
    into v_session
    from public.sessions s
    join public.listings l on l.id = s.listing_id
    join public.studios st on st.id = l.studio_id
   where s.id = p_session_id
     and st.owner_id = v_user_id
   for update of s;

  if not found then
    -- A repeated call, or a Session removed elsewhere, has nothing left to do
    if not exists (select 1 from public.sessions where id = p_session_id) then
      return 'deleted';
    end if;
    raise exception 'Session not found or access denied'
      using errcode = '42501';
  end if;

  if v_session.status = 'cancelled' then
    return 'cancelled';
  end if;

  if v_session.booked_seats > 0 or exists (
    select 1 from public.bookings
     where session_id = p_session_id
       and status in ('pending_verification', 'confirmed', 'checked_in')
  ) then
    raise exception 'Cannot remove a Session with a live Booking'
      using errcode = '23514';
  end if;

  if not exists (select 1 from public.bookings where session_id = p_session_id) then
    delete from public.sessions where id = p_session_id;
    return 'deleted';
  end if;

  -- Not a Session Cancellation: no Booking changes, so there is no reason to show and no one to notify
  update public.sessions
     set status = 'cancelled'
   where id = p_session_id;

  return 'cancelled';
end;
$$;

revoke all on function public.host_remove_session(uuid) from public, anon;
grant execute on function public.host_remove_session(uuid) to authenticated;
