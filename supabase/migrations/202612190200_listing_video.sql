-- #550: an optional Listing Video, a public TikTok video or Instagram Reel embedded on a Listing.
-- Nullable and additive, so the frontend that is live keeps working (AGENTS.md rule 7).

-- Keep in step with TIKTOK_VIDEO_ID_PATTERN and INSTAGRAM_REEL_CODE_PATTERN in src/utils/listingVideo.ts
create or replace function public.is_valid_listing_video(p_video jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_video is null
      or (
        jsonb_typeof(p_video) = 'object'
        and (select count(*) from jsonb_object_keys(p_video)) = 2
        and jsonb_typeof(p_video -> 'id') = 'string'
        and (
          (p_video ->> 'platform' = 'tiktok' and p_video ->> 'id' ~ '^[0-9]{8,25}$')
          or (p_video ->> 'platform' = 'instagram' and p_video ->> 'id' ~ '^[A-Za-z0-9_-]{5,40}$')
        )
      );
$$;

alter table public.listings
  add column if not exists video jsonb;

alter table public.listings
  drop constraint if exists listings_video_valid;
alter table public.listings
  add constraint listings_video_valid
  check (public.is_valid_listing_video(video));
