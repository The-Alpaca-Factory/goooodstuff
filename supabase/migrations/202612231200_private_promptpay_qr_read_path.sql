-- #512 PR 1: a private bucket for Static PromptPay QRs and a signed-in read path for the payment details.
-- Additive only: the public bucket and the public column reads stay until PR 2, so the live frontend keeps working.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'promptpay-qrs-private',
  'promptpay-qrs-private',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- A stored QR URL is a reference: the object has the same path in the old public and the new private bucket
create or replace function public.payment_qr_object_path(p_url text)
returns text
language sql
immutable
set search_path = public
as $$
  select substring(
    p_url from '^https?://[^/?#]+/storage/v1/object/(?:public|authenticated)/promptpay-qrs(?:-private)?/([^?#]+)'
  );
$$;

revoke all on function public.payment_qr_object_path(text) from public, anon, authenticated;

create table if not exists public.payment_detail_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

comment on table public.payment_detail_reads is
  'Which Listings a User got payment details for in the last hour (#512). It is the limit and the read grant on the QR image. Written by get_payment_details only.';

alter table public.payment_detail_reads enable row level security;
revoke all on table public.payment_detail_reads from public, anon, authenticated, service_role;
grant select on table public.payment_detail_reads to service_role;

-- Payment details of one Listing for a signed-in User. Null when there is nothing to pay to.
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
  -- The ID can fall back to the Studio's while the type describes another QR, so 13 digits
  -- is treated as a national ID unless it is the same phone number as a phone Target
  v_digits := regexp_replace(coalesce(v_promptpay_id, ''), '[^0-9]', '', 'g');
  if v_dest->>'target_type' = 'national_id' then
    v_digits := coalesce(v_dest->>'target', '');
    v_masked := true;
  elsif length(v_digits) = 13 then
    v_masked := not (
      coalesce(v_dest->>'target_type', '') = 'phone'
      and regexp_replace(v_digits, '^0066', '0') =
        regexp_replace(regexp_replace(coalesce(v_dest->>'target', ''), '[^0-9]', '', 'g'), '^0066', '0')
    );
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

revoke all on function public.get_payment_details(uuid) from public, anon;
grant execute on function public.get_payment_details(uuid) to authenticated;

-- Everything about their own QRs, for the owning Host and Admins. Other Listings give no row.
create or replace function public.get_host_payment_details(p_listing_ids uuid[])
returns table (listing_id uuid, destination jsonb, own jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.id,
    public.listing_payment_destination(l),
    jsonb_build_object(
      'promptpay_qr_url', l.promptpay_qr_url,
      'promptpay_account_name', l.promptpay_account_name,
      'promptpay_id', l.promptpay_id,
      'promptpay_target_type', l.promptpay_target_type,
      'promptpay_target', l.promptpay_target
    )
  from public.listings l
  join public.studios s on s.id = l.studio_id
  where l.id = any (p_listing_ids)
    and (s.owner_id = (select auth.uid()) or (select public.is_admin()));
$$;

revoke all on function public.get_host_payment_details(uuid[]) from public, anon;
grant execute on function public.get_host_payment_details(uuid[]) to authenticated;

-- Who may read, and so sign a link for, an object in the private bucket
create or replace function public.can_read_payment_qr(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    split_part(p_name, '/', 1) = (select auth.uid())::text
    or (select public.is_admin())
    or exists (
      select 1
        from (
          -- A read counts only while the Listing could still be read
          select r.listing_id
            from public.payment_detail_reads r
            join public.listings l on l.id = r.listing_id
            join public.studios s on s.id = l.studio_id
           where r.user_id = (select auth.uid())
             and r.read_at > now() - interval '1 hour'
             and l.status = 'published'
             and s.verification_status = 'approved'
             and public.listing_has_paid_pricing(l.price, l.pricing_options)
          union
          select b.listing_id
            from public.bookings b
           where b.guest_user_id = (select auth.uid())
             and b.status = 'pending_verification'
        ) granted
        join public.listings l on l.id = granted.listing_id
        join public.studios s on s.id = l.studio_id
        -- Previous QRs too: a Guest may still have one on screen
        join public.listing_promptpay_qrs q on q.listing_id = l.id
       where public.payment_qr_object_path(q.qr_url) = p_name
         -- A Listing that names another Host's object opens nothing
         and split_part(p_name, '/', 1) = s.owner_id::text
    );
$$;

revoke all on function public.can_read_payment_qr(text) from public, anon;
grant execute on function public.can_read_payment_qr(text) to authenticated;

-- No update or delete policy: a Booking may name a previous QR, so its image never changes
drop policy if exists promptpay_qrs_private_insert_own on storage.objects;
create policy promptpay_qrs_private_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'promptpay-qrs-private'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists promptpay_qrs_private_select on storage.objects;
create policy promptpay_qrs_private_select
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'promptpay-qrs-private' and public.can_read_payment_qr(name));
