-- #737: only a Checked In Guest can review, and never for a Cancelled Session.

create or replace function public.submit_listing_review(
  p_listing_id uuid,
  p_rating integer,
  p_comment text default ''
)
returns public.reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_comment text := trim(coalesce(p_comment, ''));
  v_booking_id uuid;
  v_reviewer_name text;
  v_review public.reviews;
begin
  if v_user_id is null then
    raise exception 'Authentication required to submit a review'
      using errcode = '42501';
  end if;

  if p_listing_id is null then
    raise exception 'Listing ID is required'
      using errcode = '22023';
  end if;

  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5 stars'
      using errcode = '22023';
  end if;

  if char_length(v_comment) > 2000 then
    raise exception 'Review comment must be 2000 characters or fewer'
      using errcode = '22023';
  end if;

  if not exists (
    select 1
      from public.listings l
     where l.id = p_listing_id
  ) then
    raise exception 'Listing not found'
      using errcode = 'P0002';
  end if;

  if exists (
    select 1
      from public.listings l
      join public.studios st on st.id = l.studio_id
     where l.id = p_listing_id
       and st.owner_id = v_user_id
  ) then
    raise exception 'You cannot review your own listing'
      using errcode = '42501';
  end if;

  -- Enforce at most 1 Review per User per Listing (backed by uq_reviews_listing_user)
  if exists (
    select 1
      from public.reviews r
     where r.listing_id = p_listing_id
       and r.user_id = v_user_id
  ) then
    raise exception 'You have already reviewed this listing'
      using errcode = '23505';
  end if;

  -- A Review needs a Checked In Booking of a started Session that is not Cancelled
  select b.id
    into v_booking_id
    from public.bookings b
    join public.sessions s on s.id = b.session_id
   where b.listing_id = p_listing_id
     and b.guest_user_id = v_user_id
     and b.status = 'checked_in'
     and s.starts_at <= now()
     and s.status <> 'cancelled'
   order by b.checked_in_at desc nulls last, b.created_at desc
   limit 1;

  if v_booking_id is null then
    if exists (
      select 1
        from public.bookings b
        join public.sessions s on s.id = b.session_id
       where b.listing_id = p_listing_id
         and b.guest_user_id = v_user_id
         and b.status = 'confirmed'
         and s.ends_at <= now()
         and s.status <> 'cancelled'
    ) then
      raise exception 'The Host has to check you in before you can review this listing'
        using errcode = '42501';
    end if;
    raise exception 'Only guests who have checked in can review this listing'
      using errcode = '42501';
  end if;

  -- Snapshot reviewer_name from profiles.display_name (fallback 'Guest')
  select coalesce(
           nullif(trim(p.display_name), ''),
           'Guest'
         )
    into v_reviewer_name
    from public.profiles p
   where p.id = v_user_id;

  v_reviewer_name := coalesce(nullif(trim(v_reviewer_name), ''), 'Guest');

  insert into public.reviews (
    listing_id,
    booking_id,
    user_id,
    reviewer_name,
    rating,
    comment
  )
  values (
    p_listing_id,
    v_booking_id,
    v_user_id,
    v_reviewer_name,
    p_rating,
    v_comment
  )
  returning * into v_review;

  return v_review;
end;
$$;
