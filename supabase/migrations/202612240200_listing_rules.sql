-- #693, #698, #700, #708: rules for Listings, Sessions, map links and profile reads, enforced for every client.

-- #693: 'deleted' is a Listing that is gone for everyone but the Guests who have a Booking for it
alter table public.listings drop constraint listings_status_check;
alter table public.listings
  add constraint listings_status_check check (status in ('published', 'paused', 'deleted'));

drop policy if exists listings_select_authenticated on public.listings;
create policy listings_select_authenticated
  on public.listings
  for select
  to authenticated
  using (
    (
      status = 'published'
      and (
        not public.listing_has_paid_pricing(price, pricing_options)
        or exists (
          select 1
          from public.studios s
          where s.id = listings.studio_id
            and s.verification_status = 'approved'
        )
      )
    )
    or (
      status <> 'deleted'
      and exists (
        select 1
        from public.studios s
        where s.id = listings.studio_id
          and s.owner_id = (select auth.uid())
      )
    )
    or (
      status = 'deleted'
      and exists (
        select 1
        from public.bookings b
        where b.listing_id = listings.id
          and b.guest_user_id = (select auth.uid())
      )
    )
    or (select public.is_admin())
  );

-- The live frontend sends a plain delete, so the rule sits on the delete itself
create or replace function public.keep_bookings_on_listing_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- A cascade from a Studio or a User account removes everything, as before
  if pg_trigger_depth() > 1 then
    return old;
  end if;

  -- A Booking locks its Session first and this Listing later, so waiting here could deadlock
  begin
    perform 1 from public.sessions where listing_id = old.id order by id for update nowait;
  exception when lock_not_available then
    raise exception 'A Booking for this workshop is in progress. Try again in a moment.'
      using errcode = '55P03';
  end;

  if exists (
    select 1 from public.bookings
     where listing_id = old.id and status = 'pending_verification'
  ) then
    raise exception 'You cannot delete this workshop while a Booking waits for verification. Approve or reject it first.'
      using errcode = '23514';
  end if;

  if exists (
    select 1 from public.bookings
     where listing_id = old.id and status = 'cancelled_refund_pending'
  ) then
    raise exception 'You cannot delete this workshop while you owe a Refund. Send it and mark it refunded first.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
      from public.bookings b
      join public.sessions s on s.id = b.session_id
     where b.listing_id = old.id
       and b.status = 'confirmed'
       and s.ends_at > now()
  ) then
    raise exception 'You cannot delete this workshop until its Sessions with confirmed Guests have ended.'
      using errcode = '23514';
  end if;

  if not exists (select 1 from public.bookings where listing_id = old.id) then
    return old;
  end if;

  update public.listings set status = 'deleted' where id = old.id and status <> 'deleted';
  return null;
end;
$$;

revoke all on function public.keep_bookings_on_listing_delete() from public, anon, authenticated;

drop trigger if exists trg_listings_keep_bookings on public.listings;
create trigger trg_listings_keep_bookings
  before delete on public.listings
  for each row execute function public.keep_bookings_on_listing_delete();

-- #693 and #708: what a signed-in User cannot write to a Listing
create or replace function public.guard_listing_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null
     and tg_op = 'UPDATE' and old.status = 'published' and new.status = 'paused' then
    raise exception 'Published workshops cannot be reverted to Draft.'
      using errcode = '23514';
  end if;

  -- Depth 1 is a client's own write: the delete and the rating recompute come from other triggers
  if auth.uid() is not null and pg_trigger_depth() = 1
     and (new.status = 'deleted' or (tg_op = 'UPDATE' and old.status = 'deleted')) then
    raise exception 'A deleted Listing cannot be written'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_listing_status() from public, anon, authenticated;

drop trigger if exists trg_listings_guard_status on public.listings;
create trigger trg_listings_guard_status
  before insert or update on public.listings
  for each row execute function public.guard_listing_status();

-- Every Booking and Host command writes its Session, so one guard covers them all
create or replace function public.guard_session_writes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing_status text;
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- #708
    if new.booked_seats <> 0 then
      raise exception 'A new Session has no booked seats'
        using errcode = '23514';
    end if;
    -- Waits for a delete in progress, then reads its result
    select status into v_listing_status
      from public.listings where id = new.listing_id for share;
  else
    select status into v_listing_status
      from public.listings where id = new.listing_id;
  end if;

  if v_listing_status = 'deleted' then
    raise exception 'This listing is not currently open for bookings'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_session_writes() from public, anon, authenticated;

drop trigger if exists trg_sessions_guard_writes on public.sessions;
create trigger trg_sessions_guard_writes
  before insert or update on public.sessions
  for each row execute function public.guard_session_writes();

-- #698: the same rule as getSafeGoogleMapsUrl; tests/helpers/googleMapsUrls.ts holds the shared cases
create or replace function public.is_google_maps_url(p_url text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_url like 'https://%' -- the older column check wants a lower-case scheme
     and p_url ~* '^https://(maps\.app\.goo\.gl|maps\.google\.com|maps\.google\.co\.th|goo\.gl/maps|(www\.)?google\.(com|co\.th)/maps)([/?#][^\s\u00a0\\]*)?$'
     and p_url !~* '^https://[^?#]*/(\.|%2e){1,2}([/?#]|$)';
$$;

-- Triggers, not check constraints: an old link must not block other changes to its row
create or replace function public.guard_listing_maps_url()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (tg_op = 'INSERT' or new.google_maps_url is distinct from old.google_maps_url)
     and btrim(coalesce(new.google_maps_url, '')) <> ''
     and not public.is_google_maps_url(new.google_maps_url) then
    raise exception 'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.guard_studio_maps_url()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (tg_op = 'INSERT' or new.default_google_maps_url is distinct from old.default_google_maps_url)
     and btrim(coalesce(new.default_google_maps_url, '')) <> ''
     and not public.is_google_maps_url(new.default_google_maps_url) then
    raise exception 'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_listings_guard_maps_url on public.listings;
create trigger trg_listings_guard_maps_url
  before insert or update on public.listings
  for each row execute function public.guard_listing_maps_url();

drop trigger if exists trg_studios_guard_maps_url on public.studios;
create trigger trg_studios_guard_maps_url
  before insert or update on public.studios
  for each row execute function public.guard_studio_maps_url();

-- #700: a Host never reads a Guest's profile row
drop policy if exists profiles_select_authenticated on public.profiles;
create policy profiles_select_authenticated
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id or (select public.is_admin()));

-- The one profile value a Host gets: a computed column that trusts only the row's id, because a caller can send any row
create or replace function public.booking_guest_email(b public.bookings)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.email
    from public.bookings cur
    join public.studios s on s.id = cur.studio_id
    join public.profiles p on p.id = cur.guest_user_id
   where cur.id = b.id
     and s.owner_id = auth.uid();
$$;

revoke all on function public.booking_guest_email(public.bookings) from public, anon;
grant execute on function public.booking_guest_email(public.bookings) to authenticated, service_role;

-- #693: a Guest still reads the Studio after its last Published free Listing is deleted.
-- Security definer, because the bookings policy reads studios. Studio private columns stay behind column grants.
create or replace function public.my_booked_studio_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select studio_id from public.bookings where guest_user_id = auth.uid();
$$;

revoke all on function public.my_booked_studio_ids() from public, anon;
grant execute on function public.my_booked_studio_ids() to authenticated, service_role;

drop policy if exists studios_select_authenticated on public.studios;
create policy studios_select_authenticated
  on public.studios
  for select
  to authenticated
  using (
    verification_status = 'approved'
    or public.studio_has_published_free_listing(id)
    or (select auth.uid()) = owner_id
    or (select public.is_admin())
    -- Not correlated, so it runs once for the query and not once for each Studio
    or id in (select public.my_booked_studio_ids())
  );
