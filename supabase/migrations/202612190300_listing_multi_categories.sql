-- #195: Multi-select categories & custom specialties on listings, appended to public_listings
-- Backward-compatible: additive columns with '{}' defaults and columns appended at the end of the view.

alter table public.listings
  add column if not exists categories text[] not null default '{}',
  add column if not exists custom_categories text[] not null default '{}';

update public.listings
   set categories = array[category]
 where coalesce(array_length(categories, 1), 0) = 0
   and category is not null
   and btrim(category) <> ''
   and category <> 'Other';

update public.listings
   set custom_categories = array[btrim(custom_category_label)]
 where coalesce(array_length(custom_categories, 1), 0) = 0
   and custom_category_label is not null
   and btrim(custom_category_label) <> '';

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
  l.custom_categories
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
