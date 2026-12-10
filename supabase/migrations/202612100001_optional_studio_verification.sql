-- #169: Optional Host Verification (unverified default), verification link/note/docs,
-- and free-listing (฿0) publish & public visibility gate.

-- 1. Update public.studios verification_status constraint, default, and verification metadata columns
alter table public.studios
  drop constraint if exists studios_verification_status_check;

alter table public.studios
  add constraint studios_verification_status_check
  check (verification_status in ('unverified', 'pending', 'approved', 'rejected'));

alter table public.studios
  alter column verification_status set default 'unverified';

alter table public.studios
  add column if not exists verification_link text,
  add column if not exists verification_note text,
  add column if not exists verification_documents jsonb not null default '[]'::jsonb;

-- 2. Helper to check whether a Studio has a published free listing without triggering RLS recursion
create or replace function public.studio_has_published_free_listing(p_studio_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.listings l
    where l.studio_id = p_studio_id
      and l.status = 'published'
      and l.price = 0
  );
$$;

revoke all on function public.studio_has_published_free_listing(uuid) from public;
grant execute on function public.studio_has_published_free_listing(uuid) to anon, authenticated;

-- 3. Update public.studios RLS policies
drop policy if exists studios_insert_own_pending on public.studios;
drop policy if exists studios_insert_own_unverified on public.studios;
create policy studios_insert_own_unverified
  on public.studios
  for insert
  to authenticated
  with check (
    auth.uid() = owner_id
    and verification_status = 'unverified'
    and rejection_note is null
    and verified_at is null
  );

drop policy if exists studios_select_approved on public.studios;
create policy studios_select_approved
  on public.studios
  for select
  to anon, authenticated
  using (
    verification_status = 'approved'
    or public.studio_has_published_free_listing(id)
  );

-- 4. Update protect_studio_verification() trigger to allow unverified/rejected -> pending with verification_link
create or replace function public.protect_studio_verification()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), '');
  is_privileged boolean := (
    jwt_role = 'service_role'
    or current_user in ('postgres', 'supabase_admin', 'service_role')
    or public.is_admin()
  );
begin
  if not is_privileged then
    if tg_op = 'INSERT' then
      if new.verification_status is distinct from 'unverified' then
        raise exception 'Forbidden: new studios must start with unverified verification_status' using errcode = '42501';
      end if;
      if new.rejection_note is not null or new.verified_at is not null then
        raise exception 'Forbidden: cannot set verification metadata on studio creation' using errcode = '42501';
      end if;
    elsif tg_op = 'UPDATE' then
      if new.owner_id is distinct from old.owner_id then
        raise exception 'Forbidden: cannot transfer studio ownership' using errcode = '42501';
      end if;

      if new.verification_status is distinct from old.verification_status then
        if old.verification_status in ('unverified', 'rejected')
          and new.verification_status = 'pending' then
          if new.verification_link is null or length(trim(new.verification_link)) = 0 then
            raise exception 'Forbidden: verification_link is required when submitting for Host Verification' using errcode = '42501';
          end if;
          new.rejection_note := null;
          new.verified_at := null;
        else
          raise exception 'Forbidden: only platform admins can update studio verification status' using errcode = '42501';
        end if;
      else
        if new.rejection_note is distinct from old.rejection_note
          or new.verified_at is distinct from old.verified_at then
          raise exception 'Forbidden: only platform admins can update studio verification metadata' using errcode = '42501';
        end if;
      end if;
    end if;
  else
    -- Auto-stamp verified_at when an admin approves a studio
    if new.verification_status = 'approved' and new.verified_at is null then
      new.verified_at = now();
    elsif new.verification_status <> 'approved' and tg_op = 'UPDATE' and new.verification_status is distinct from old.verification_status then
      new.verified_at = null;
    end if;
  end if;

  return new;
end;
$$;

-- 5. Update listing publish gate: free (price = 0) listings publish without Host Verification; paid require approved + PromptPay QR
create or replace function public.enforce_listing_publish_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  studio_status text;
begin
  if new.status = 'published' then
    select s.verification_status
      into studio_status
      from public.studios s
     where s.id = new.studio_id;

    if studio_status is null then
      raise exception 'Forbidden: studio not found for listing publish'
        using errcode = '42501';
    end if;

    if new.price > 0 then
      if studio_status is distinct from 'approved' then
        raise exception 'Forbidden: studio must have approved Host Verification before publishing a paid listing (current status: %)',
          coalesce(studio_status, 'missing')
          using errcode = '42501';
      end if;

      if new.promptpay_qr_url is null or trim(new.promptpay_qr_url) = '' then
        raise exception 'Paid listings (price > 0) require a Static PromptPay QR before publishing'
          using errcode = '23514';
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- 6. Update public SELECT RLS policies on listings, sessions, and reviews to expose published free (price = 0) listings
drop policy if exists listings_select_public on public.listings;
create policy listings_select_public
  on public.listings
  for select
  to anon, authenticated
  using (
    status = 'published'
    and (
      price = 0
      or exists (
        select 1
        from public.studios s
        where s.id = listings.studio_id
          and s.verification_status = 'approved'
      )
    )
  );

drop policy if exists sessions_select_public on public.sessions;
create policy sessions_select_public
  on public.sessions
  for select
  to anon, authenticated
  using (
    status <> 'cancelled'
    and exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and l.status = 'published'
        and (l.price = 0 or s.verification_status = 'approved')
    )
  );

drop policy if exists reviews_select_public on public.reviews;
create policy reviews_select_public
  on public.reviews
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = reviews.listing_id
        and l.status = 'published'
        and (l.price = 0 or s.verification_status = 'approved')
    )
  );

-- 7. Allow create_free_booking() on any published free (price = 0) listing regardless of studio verification_status
create or replace function public.create_free_booking(
  p_session_id uuid,
  p_adults integer,
  p_youths integer,
  p_guest_name text,
  p_guest_contact text,
  p_guest_note text default null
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
  v_guest_name text := trim(coalesce(p_guest_name, ''));
  v_guest_contact text := trim(coalesce(p_guest_contact, ''));
  v_guest_note text := nullif(trim(coalesce(p_guest_note, '')), '');
  v_session record;
  v_new_booked_seats integer;
  v_ticket_code text;
  v_booking public.bookings;
begin
  if v_user_id is null then
    raise exception 'Authentication required to create a booking'
      using errcode = '42501';
  end if;

  if v_adults < 0 or v_youths < 0 or v_seats < 1 then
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

  if v_session.listing_status <> 'published' then
    raise exception 'This listing is not currently open for bookings'
      using errcode = '22023';
  end if;

  if v_session.listing_price <> 0 then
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

revoke all on function public.create_free_booking(uuid, integer, integer, text, text, text) from public;
grant execute on function public.create_free_booking(uuid, integer, integer, text, text, text) to authenticated;
