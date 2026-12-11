-- #236: Publicly visible listings as a view, so Discover can LIMIT only visible rows.
-- Additive: the listings table and its policies are unchanged, so the live frontend keeps working.
create or replace view public.public_listings
with (security_invoker = on)
as
select l.*
from public.listings l
where l.status = 'published'
  and (
    l.price = 0
    or exists (
      select 1
      from public.studios s
      where s.id = l.studio_id
        and s.verification_status = 'approved'
    )
  );

revoke all on public.public_listings from public, anon, authenticated;
grant select on public.public_listings to anon, authenticated;
