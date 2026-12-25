-- #768: a User deletes their own User only while it is new and empty. The Worker passes the id from the verified token.
-- A new table that holds something a User made must be checked here: the delete cascades to it.

create or replace function public.delete_empty_user(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  -- get_payment_details holds this lock while it records a read. It goes first: that function takes it before its key-share lock on the Auth user.
  perform pg_advisory_xact_lock(hashtextextended('payment_details:' || p_user_id::text, 0));
  -- A new Booking, Studio or review takes a key-share lock on the profile, so these locks make it wait, or make us wait and then see it.
  -- Auth's order is sessions (token refresh), users, then profiles (sync_profile_email), so follow it to avoid a deadlock.
  perform 1 from auth.sessions s where s.user_id = p_user_id for update;
  perform 1 from auth.users u where u.id = p_user_id for update;
  if not found then
    return true;
  end if;
  perform 1 from public.profiles p where p.id = p_user_id for update;

  if exists (
       select 1 from public.profiles p
        where p.id = p_user_id and (p.onboarding_completed or p.is_admin)
     )
     or exists (select 1 from public.bookings b where b.guest_user_id = p_user_id)
     or exists (select 1 from public.studios s where s.owner_id = p_user_id)
     or exists (select 1 from public.reviews r where r.user_id = p_user_id)
     -- A delete and a new sign-in must not reset the read limit; the window is c_window of get_payment_details
     or exists (
       select 1 from public.payment_detail_reads r
        where r.user_id = p_user_id and r.read_at > now() - interval '1 hour'
     )
     -- An uploaded file, such as a Transfer Slip, would stay behind with no owner
     or exists (
       select 1 from storage.objects o
        where o.owner_id = p_user_id::text or o.name like p_user_id::text || '/%'
     )
  then
    return false;
  end if;

  delete from auth.users u where u.id = p_user_id;
  return true;
end;
$$;

revoke all on function public.delete_empty_user(uuid) from public, anon, authenticated;
grant execute on function public.delete_empty_user(uuid) to service_role;
