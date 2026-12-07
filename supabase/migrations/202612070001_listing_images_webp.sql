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
-- CASE forces the type check first; AND does not guarantee evaluation order
where case
  when jsonb_typeof(images) = 'array' then exists (
    select 1
    from jsonb_array_elements(images) as e(img)
    where e.img ->> 'url' ~ '^/([^/[:space:]]+/)*images/activities/[a-z0-9-]+\.png$'
  )
  else false
end;
