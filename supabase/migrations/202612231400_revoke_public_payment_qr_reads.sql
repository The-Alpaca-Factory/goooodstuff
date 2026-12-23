-- #512 PR 2: stop every public read of a Host's payment identifiers and QR images.
-- Needs the frontend of #675 or later: an older one selects the columns revoked here.

-- Referenced QRs that only the old public bucket holds: closing it would break them
create or replace function public.payment_qrs_not_copied()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
    from (
      select public.payment_qr_object_path(u.url) as path
        from (
          select promptpay_qr_url as url from public.listings
          union all
          select default_promptpay_qr_url from public.studios
          union all
          select qr_url from public.listing_promptpay_qrs
        ) u
       group by 1
    ) p
   where exists (
       select 1 from storage.objects o
        where o.bucket_id = 'promptpay-qrs' and o.name = p.path
     )
     and not exists (
       select 1 from storage.objects o
        where o.bucket_id = 'promptpay-qrs-private' and o.name = p.path
     );
$$;

revoke all on function public.payment_qrs_not_copied() from public, anon, authenticated;
grant execute on function public.payment_qrs_not_copied() to service_role;

-- First, so a database with images left to copy changes nothing
do $$
declare
  v_missing integer := public.payment_qrs_not_copied();
begin
  if v_missing > 0 then
    raise exception '% PromptPay QR image(s) are not in the private bucket yet', v_missing
      using hint = 'Run: bun scripts/copy-promptpay-qrs.ts --apply (see README), then deploy again.';
  end if;
end;
$$;

-- RLS filters rows, not columns (#178). A new public column on listings must be added to this grant.
revoke select on public.listings from anon, authenticated;

grant select (
  id,
  studio_id,
  slug,
  title,
  tagline,
  category,
  custom_category_label,
  neighborhood,
  meeting_point,
  meeting_note,
  level,
  price,
  youth_allowed,
  youth_price,
  youth_note,
  duration_hours,
  max_group_size,
  cancellation_policy,
  images,
  about,
  status,
  rating_avg,
  review_count,
  created_at,
  updated_at,
  google_maps_url,
  highlights,
  pricing_options,
  schedule_config,
  video,
  categories,
  custom_categories
) on public.listings to anon, authenticated;

revoke select (
  default_promptpay_qr_url,
  default_promptpay_account_name,
  default_promptpay_id,
  default_promptpay_target_type,
  default_promptpay_target
) on public.studios from anon, authenticated;

-- The PromptPay ID now always belongs to the same record as the QR; it was borrowed from the other one
create or replace function public.listing_payment_destination(l public.listings)
returns jsonb
language sql
stable
set search_path = public
as $$
  with s as (
    select
      nullif(btrim(st.default_promptpay_qr_url, E' \t\r\n'), '') as qr_url,
      nullif(btrim(st.default_promptpay_account_name, E' \t\r\n'), '') as account_name,
      nullif(btrim(st.default_promptpay_id, E' \t\r\n'), '') as promptpay_id,
      st.default_promptpay_target_type as target_type,
      st.default_promptpay_target as target
    from public.studios st
    where st.id = l.studio_id
  ),
  o as (
    select
      nullif(btrim(l.promptpay_qr_url, E' \t\r\n'), '') as qr_url,
      nullif(btrim(l.promptpay_account_name, E' \t\r\n'), '') as account_name,
      nullif(btrim(l.promptpay_id, E' \t\r\n'), '') as promptpay_id
  )
  select jsonb_build_object(
    'qr_url', coalesce(o.qr_url, s.qr_url),
    'account_name', case when o.qr_url is not null
      then coalesce(o.account_name, s.account_name)
      else coalesce(s.account_name, o.account_name) end,
    'promptpay_id', case when o.qr_url is not null then o.promptpay_id else s.promptpay_id end,
    'target_type', case when o.qr_url is not null then l.promptpay_target_type else s.target_type end,
    'target', case when o.qr_url is not null then l.promptpay_target else s.target end
  )
  from o left join s on true;
$$;

-- Only database functions use it now: they run as the owner
revoke all on function public.listing_payment_destination(public.listings) from public, anon, authenticated;
grant execute on function public.listing_payment_destination(public.listings) to service_role;

-- Close the old public bucket. Its objects stay; only the service role reaches them.
update storage.buckets set public = false where id = 'promptpay-qrs';

drop policy if exists listing_assets_select_anon on storage.objects;
create policy listing_assets_select_anon
  on storage.objects
  for select
  to anon
  using (bucket_id = 'listing-covers');

drop policy if exists objects_select_authenticated on storage.objects;
create policy objects_select_authenticated
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'listing-covers'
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
    bucket_id = 'listing-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists listing_assets_update_own on storage.objects;
create policy listing_assets_update_own
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'listing-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'listing-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists listing_assets_delete_own on storage.objects;
create policy listing_assets_delete_own
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'listing-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- get_payment_details from 202612231200; only the masking of a typed ID changes
create or replace function public.get_payment_details(p_listing_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c_max_listings constant integer := 20;
  c_window constant interval := interval '1 hour';
  v_user_id uuid := auth.uid();
  v_listing public.listings;
  v_owner_id uuid;
  v_verification text;
  v_dest jsonb;
  v_promptpay_id text;
  v_digits text;
  v_masked boolean := false;
begin
  if v_user_id is null then
    raise exception 'Sign in to see the PromptPay QR'
      using errcode = '42501';
  end if;

  select l.* into v_listing from public.listings l where l.id = p_listing_id;
  if not found then
    return null;
  end if;
  select s.owner_id, s.verification_status
    into v_owner_id, v_verification
    from public.studios s
   where s.id = v_listing.studio_id;

  v_dest := public.listing_payment_destination(v_listing);
  if v_dest->>'qr_url' is null then
    return null;
  end if;

  if v_owner_id is distinct from v_user_id
     and not public.is_admin()
     -- A Guest with a slip to replace always gets the QR, and it does not count
     and not exists (
       select 1
         from public.bookings b
        where b.listing_id = p_listing_id
          and b.guest_user_id = v_user_id
          and b.status = 'pending_verification'
     ) then
    -- SECURITY DEFINER skips RLS, so the public rules for a Listing are repeated here
    if v_listing.status <> 'published'
       or v_verification is distinct from 'approved'
       or not public.listing_has_paid_pricing(v_listing.price, v_listing.pricing_options) then
      return null;
    end if;

    -- Serialise one User's parallel reads so they cannot all pass the count
    perform pg_advisory_xact_lock(hashtextextended('payment_details:' || v_user_id::text, 0));

    delete from public.payment_detail_reads r
     where r.user_id = v_user_id and r.read_at <= now() - c_window;

    if not exists (
      select 1
        from public.payment_detail_reads r
       where r.user_id = v_user_id and r.listing_id = p_listing_id
    ) then
      if (select count(*) from public.payment_detail_reads r where r.user_id = v_user_id) >= c_max_listings then
        raise exception 'payment_details_rate_limited'
          using errcode = 'PT429',
                hint = 'You opened payment details for too many listings. Try again in an hour.';
      end if;

      insert into public.payment_detail_reads (user_id, listing_id)
      values (v_user_id, p_listing_id);
    end if;
  end if;

  v_promptpay_id := v_dest->>'promptpay_id';
  -- A typed ID from before the QR was decoded can hold a national ID, also with extra digits.
  -- 13 digits or more is masked unless it is the decoded phone number or e-wallet ID of this QR.
  v_digits := regexp_replace(
    translate(coalesce(v_promptpay_id, ''), '๐๑๒๓๔๕๖๗๘๙', '0123456789'), '[^0-9]', '', 'g');
  if v_dest->>'target_type' = 'national_id' then
    v_digits := coalesce(v_dest->>'target', '');
    v_masked := true;
  elsif length(v_digits) >= 13 then
    v_masked := not coalesce(
      case v_dest->>'target_type'
        when 'phone' then length(v_digits) = 13
          and regexp_replace(v_digits, '^0066', '0') = regexp_replace(v_dest->>'target', '^0066', '0')
        when 'ewallet' then v_digits = v_dest->>'target'
      end, false);
  end if;
  if v_masked then
    v_promptpay_id := case when v_digits ~ '^[0-9]{13}$'
      then 'x-xxxx-xxxxx-' || substr(v_digits, 11, 2) || '-' || substr(v_digits, 13, 1)
      else 'x-xxxx-xxxxx-xx-x'
    end;
  end if;

  return jsonb_build_object(
    'qr_id', public.listing_promptpay_qr_id(v_listing),
    'qr_url', v_dest->>'qr_url',
    'account_name', v_dest->>'account_name',
    'promptpay_id', v_promptpay_id,
    'promptpay_id_masked', v_masked,
    'target_type', v_dest->>'target_type'
  );
end;
$$;
