-- Preset cover photos moved from PNG to WebP (#18). Rewrite saved image URLs.
update public.listings
set images = (
  select coalesce(
    jsonb_agg(
      case
        when img ->> 'url' ~ '^/([^/[:space:]]+/)*images/activities/[a-z0-9-]+\.png$'
          then jsonb_set(img, '{url}', to_jsonb(regexp_replace(img ->> 'url', '\.png$', '.webp')))
        else img
      end
      order by ord
    ),
    '[]'::jsonb
  )
  from jsonb_array_elements(images) with ordinality as t(img, ord)
)
where jsonb_typeof(images) = 'array' and exists (
  select 1
  from jsonb_array_elements(images) as e(img)
  where e.img ->> 'url' ~ '^/([^/[:space:]]+/)*images/activities/[a-z0-9-]+\.png$'
);
