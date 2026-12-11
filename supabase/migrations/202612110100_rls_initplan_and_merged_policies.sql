-- #215: evaluate auth.uid() and is_admin() once per query, and merge permissive SELECT and UPDATE policies.
-- Semantics are unchanged: each merged policy is the OR of the policies it replaces, for the same role.

-- bookings
drop policy if exists bookings_select_guest on public.bookings;
drop policy if exists bookings_select_studio_owner on public.bookings;
drop policy if exists bookings_select_admin on public.bookings;
create policy bookings_select_authenticated
  on public.bookings
  for select
  to authenticated
  using (
    (select auth.uid()) = guest_user_id
    or exists (
      select 1
      from public.studios s
      where s.id = bookings.studio_id
        and s.owner_id = (select auth.uid())
    )
    or (select public.is_admin())
  );

-- profiles
drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_select_admin on public.profiles;
drop policy if exists profiles_select_studio_booking_guest on public.profiles;
create policy profiles_select_authenticated
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select public.is_admin())
    or exists (
      select 1
      from public.bookings b
      join public.studios s on s.id = b.studio_id
      where b.guest_user_id = profiles.id
        and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- studios
drop policy if exists studios_select_approved on public.studios;
drop policy if exists studios_select_own on public.studios;
drop policy if exists studios_select_admin on public.studios;
create policy studios_select_anon
  on public.studios
  for select
  to anon
  using (
    verification_status = 'approved'
    or public.studio_has_published_free_listing(id)
  );
create policy studios_select_authenticated
  on public.studios
  for select
  to authenticated
  using (
    verification_status = 'approved'
    or public.studio_has_published_free_listing(id)
    or (select auth.uid()) = owner_id
    or (select public.is_admin())
  );

drop policy if exists studios_insert_own_unverified on public.studios;
create policy studios_insert_own_unverified
  on public.studios
  for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
    and verification_status = 'unverified'
    and rejection_note is null
    and verified_at is null
  );

drop policy if exists studios_update_own on public.studios;
drop policy if exists studios_update_admin on public.studios;
create policy studios_update_authenticated
  on public.studios
  for update
  to authenticated
  using ((select auth.uid()) = owner_id or (select public.is_admin()))
  with check ((select auth.uid()) = owner_id or (select public.is_admin()));

-- listings
drop policy if exists listings_select_public on public.listings;
drop policy if exists listings_select_own on public.listings;
drop policy if exists listings_select_admin on public.listings;
create policy listings_select_anon
  on public.listings
  for select
  to anon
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
create policy listings_select_authenticated
  on public.listings
  for select
  to authenticated
  using (
    (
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
    )
    or exists (
      select 1
      from public.studios s
      where s.id = listings.studio_id
        and s.owner_id = (select auth.uid())
    )
    or (select public.is_admin())
  );

drop policy if exists listings_insert_own on public.listings;
create policy listings_insert_own
  on public.listings
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.studios s
      where s.id = listings.studio_id
        and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists listings_update_own on public.listings;
create policy listings_update_own
  on public.listings
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.studios s
      where s.id = listings.studio_id
        and s.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.studios s
      where s.id = listings.studio_id
        and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists listings_delete_own on public.listings;
create policy listings_delete_own
  on public.listings
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.studios s
      where s.id = listings.studio_id
        and s.owner_id = (select auth.uid())
    )
  );

-- sessions
drop policy if exists sessions_select_public on public.sessions;
drop policy if exists sessions_select_own on public.sessions;
drop policy if exists sessions_select_admin on public.sessions;
drop policy if exists sessions_select_booked_guest on public.sessions;
create policy sessions_select_anon
  on public.sessions
  for select
  to anon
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
create policy sessions_select_authenticated
  on public.sessions
  for select
  to authenticated
  using (
    (
      status <> 'cancelled'
      and exists (
        select 1
        from public.listings l
        join public.studios s on s.id = l.studio_id
        where l.id = sessions.listing_id
          and l.status = 'published'
          and (l.price = 0 or s.verification_status = 'approved')
      )
    )
    or exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and s.owner_id = (select auth.uid())
    )
    or (select public.is_admin())
    or exists (
      select 1
      from public.bookings b
      where b.session_id = sessions.id
        and b.guest_user_id = (select auth.uid())
    )
  );

drop policy if exists sessions_insert_own on public.sessions;
create policy sessions_insert_own
  on public.sessions
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists sessions_update_own on public.sessions;
create policy sessions_update_own
  on public.sessions
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and s.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and s.owner_id = (select auth.uid())
    )
  );

drop policy if exists sessions_delete_own on public.sessions;
create policy sessions_delete_own
  on public.sessions
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and s.owner_id = (select auth.uid())
    )
  );

-- reviews
drop policy if exists reviews_select_public on public.reviews;
drop policy if exists reviews_select_author on public.reviews;
drop policy if exists reviews_select_studio_owner on public.reviews;
drop policy if exists reviews_select_admin on public.reviews;
create policy reviews_select_anon
  on public.reviews
  for select
  to anon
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
create policy reviews_select_authenticated
  on public.reviews
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = reviews.listing_id
        and l.status = 'published'
        and (l.price = 0 or s.verification_status = 'approved')
    )
    or (select auth.uid()) = user_id
    or exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = reviews.listing_id
        and s.owner_id = (select auth.uid())
    )
    or (select public.is_admin())
  );

-- storage.objects
drop policy if exists listing_assets_select_public on storage.objects;
drop policy if exists transfer_slips_select_own on storage.objects;
drop policy if exists transfer_slips_select_studio_owner on storage.objects;
drop policy if exists transfer_slips_select_admin on storage.objects;
create policy listing_assets_select_anon
  on storage.objects
  for select
  to anon
  using (bucket_id in ('listing-covers', 'promptpay-qrs'));
create policy objects_select_authenticated
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id in ('listing-covers', 'promptpay-qrs')
    or (
      bucket_id = 'transfer-slips'
      and (
        (storage.foldername(name))[1] = (select auth.uid())::text
        or exists (
          select 1
          from public.bookings b
          join public.studios s on s.id = b.studio_id
          where s.owner_id = (select auth.uid())
            and b.transfer_slip_path = objects.name
        )
        or (select public.is_admin())
      )
    )
  );

drop policy if exists listing_assets_insert_own on storage.objects;
create policy listing_assets_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id in ('listing-covers', 'promptpay-qrs')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists listing_assets_update_own on storage.objects;
create policy listing_assets_update_own
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id in ('listing-covers', 'promptpay-qrs')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('listing-covers', 'promptpay-qrs')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists listing_assets_delete_own on storage.objects;
create policy listing_assets_delete_own
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id in ('listing-covers', 'promptpay-qrs')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists transfer_slips_insert_own on storage.objects;
create policy transfer_slips_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'transfer-slips'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
