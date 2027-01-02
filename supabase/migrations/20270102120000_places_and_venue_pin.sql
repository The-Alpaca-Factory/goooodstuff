-- Place search files for Hosts and the map pin of a Listing's venue (ADR 0025).
-- Public open data, filled by scripts/load-places.ts. No policy on storage.objects, so only the service role writes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('places', 'places', true, 1048576, array['application/gzip'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

alter table public.listings
  add column if not exists venue_lat double precision,
  add column if not exists venue_lng double precision;

alter table public.listings
  add constraint listings_venue_pin_valid check (
    (venue_lat is null and venue_lng is null)
    or (
      venue_lat is not null and venue_lng is not null
      and venue_lat between -90 and 90
      and venue_lng between -180 and 180
    )
  );

-- Reads of listings are granted column by column
grant select (venue_lat, venue_lng) on public.listings to authenticated;
