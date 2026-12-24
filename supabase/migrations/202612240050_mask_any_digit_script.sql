-- get_payment_details from 202612231400; only the digits that the mask of a typed ID knows change (#686)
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
  -- The zero of each Unicode decimal digit block (Nd); a list, because [[:digit:]] depends on the locale
  c_zeros constant integer[] := array[
    48, 1632, 1776, 1984, 2406, 2534, 2662, 2790, 2918, 3046,
    3174, 3302, 3430, 3558, 3664, 3792, 3872, 4160, 4240, 6112,
    6160, 6470, 6608, 6784, 6800, 6992, 7088, 7232, 7248, 42528,
    43216, 43264, 43472, 43504, 43600, 44016, 65296, 66720, 68912, 68928,
    69734, 69872, 69942, 70096, 70384, 70736, 70864, 71248, 71360, 71376,
    71386, 71472, 71904, 72016, 72688, 72784, 73040, 73120, 73184, 73552,
    90416, 92768, 92864, 93008, 93552, 118000, 120782, 120792, 120802, 120812,
    120822, 123200, 123632, 124144, 124401, 125264, 130032
  ];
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
  -- NFKC covers full-width and styled digits; the list covers the digits of every other script
  v_digits := regexp_replace(
    translate(
      normalize(coalesce(v_promptpay_id, ''), NFKC),
      (select string_agg(chr(z.zero + d.digit), '' order by z.zero, d.digit)
         from unnest(c_zeros) as z(zero), generate_series(0, 9) as d(digit)),
      repeat('0123456789', cardinality(c_zeros))),
    '[^0-9]', '', 'g');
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
