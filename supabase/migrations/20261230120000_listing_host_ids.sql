-- Per-workshop host selection: stores selected StudioHostMember IDs from studios.hosts.
-- Backward-compatible: defaults to empty array, column appended to public_listings view.
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS host_ids text[] NOT NULL DEFAULT '{}'::text[];

GRANT SELECT (host_ids) ON public.listings TO anon, authenticated;

create or replace view public.public_listings
with (security_invoker = on)
as
select
  l.id,
  l.studio_id,
  l.slug,
  l.title,
  l.tagline,
  l.category,
  l.custom_category_label,
  l.neighborhood,
  l.meeting_point,
  l.price,
  l.youth_allowed,
  l.youth_price,
  l.duration_hours,
  l.max_group_size,
  l.images,
  l.status,
  l.rating_avg,
  l.review_count,
  l.created_at,
  l.categories,
  l.custom_categories,
  l.pricing_options,
  l.host_ids
from public.listings l
where l.status = 'published'
  and (
    not public.listing_has_paid_pricing(l.price, l.pricing_options)
    or exists (
      select 1
      from public.studios s
      where s.id = l.studio_id
        and s.verification_status = 'approved'
    )
  );

revoke all on public.public_listings from public, anon, authenticated;
grant select on public.public_listings to anon, authenticated;
