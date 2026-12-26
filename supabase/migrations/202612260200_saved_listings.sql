-- #799: Saved Listings live in the User's account. Only new objects, so the live frontend is not affected.
-- Keyed by slug, which the device stores: a Listing that is not public can still be saved, and no read of it is needed.
-- delete_empty_user does not count these rows: a User with only Saved Listings is still empty, and the cascade removes them.

create table if not exists public.saved_listings (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  listing_slug text not null references public.listings(slug) on delete cascade on update cascade,
  -- clock_timestamp keeps the order of rows that one insert adds
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, listing_slug)
);

create index if not exists saved_listings_listing_slug_idx on public.saved_listings (listing_slug);

alter table public.saved_listings enable row level security;

drop policy if exists "Users read their own Saved Listings" on public.saved_listings;
create policy "Users read their own Saved Listings"
  on public.saved_listings for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users add their own Saved Listings" on public.saved_listings;
create policy "Users add their own Saved Listings"
  on public.saved_listings for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users remove their own Saved Listings" on public.saved_listings;
create policy "Users remove their own Saved Listings"
  on public.saved_listings for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.saved_listings from anon, authenticated;
grant select, insert, delete on table public.saved_listings to authenticated;
grant all on table public.saved_listings to service_role;
