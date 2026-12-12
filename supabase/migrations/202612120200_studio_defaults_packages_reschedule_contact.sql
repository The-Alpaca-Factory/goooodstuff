-- #193: Studio defaults, IG-native listing fields & package options, reschedule_48h policy, and booked-guest host contact
-- Backward-compatible deploy: existing RPC callers without p_selected_options continue to work unchanged.

-- 1. public.studios default location/payment columns + private host_contact column
alter table public.studios
  add column if not exists default_meeting_point text not null default '',
  add column if not exists default_meeting_note text not null default '',
  add column if not exists default_google_maps_url text,
  add column if not exists default_promptpay_qr_url text,
  add column if not exists default_promptpay_account_name text,
  add column if not exists default_promptpay_id text,
  add column if not exists host_contact text;

alter table public.studios
  drop constraint if exists studios_default_google_maps_url_safe;
alter table public.studios
  add constraint studios_default_google_maps_url_safe
  check (
    default_google_maps_url is null
    or btrim(default_google_maps_url) = ''
    or default_google_maps_url ~ '^https://[^\s]+$'
  );

alter table public.studios
  drop constraint if exists studios_default_promptpay_qr_url_safe;
alter table public.studios
  add constraint studios_default_promptpay_qr_url_safe
  check (
    default_promptpay_qr_url is null
    or btrim(default_promptpay_qr_url) = ''
    or default_promptpay_qr_url ~ '^https://[^\s]+$'
    or default_promptpay_qr_url ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?/[^\s]*$'
  );

-- Expose public Studio defaults while keeping host_contact strictly private from table SELECT
grant select (
  default_meeting_point,
  default_meeting_note,
  default_google_maps_url,
  default_promptpay_qr_url,
  default_promptpay_account_name,
  default_promptpay_id
) on public.studios to anon, authenticated;

revoke select (host_contact) on public.studios from anon, authenticated;

-- Recreate get_studio_private_fields to include host_contact for Studio owners and admins
drop function if exists public.get_studio_private_fields(uuid[]);

create function public.get_studio_private_fields(p_studio_ids uuid[])
returns table (
  studio_id uuid,
  verification_link text,
  verification_note text,
  verification_documents jsonb,
  rejection_note text,
  host_contact text
)
language sql
security definer
stable
set search_path = public
as $$
  select
    s.id,
    s.verification_link,
    s.verification_note,
    s.verification_documents,
    s.rejection_note,
    s.host_contact
  from public.studios s
  where s.id = any(p_studio_ids)
    and (s.owner_id = auth.uid() or public.is_admin());
$$;

revoke all on function public.get_studio_private_fields(uuid[]) from public, anon;
grant execute on function public.get_studio_private_fields(uuid[]) to authenticated;

-- Privacy-safe Host contact lookup for booked Guests (non-rejected Bookings), Studio owners, and admins
create or replace function public.get_booking_host_contact(p_booking_id uuid)
returns text
language sql
security definer
stable
set search_path = public
as $$
  select nullif(btrim(s.host_contact), '')
  from public.bookings b
  join public.studios s on s.id = b.studio_id
  where b.id = p_booking_id
    and auth.uid() is not null
    and (
      (b.guest_user_id = auth.uid() and b.status <> 'rejected')
      or s.owner_id = auth.uid()
      or public.is_admin()
    );
$$;

revoke all on function public.get_booking_host_contact(uuid) from public, anon;
grant execute on function public.get_booking_host_contact(uuid) to authenticated;

-- 2. public.listings IG-native fields, package pricing options, schedule metadata, and reschedule_48h policy
alter table public.listings
  add column if not exists google_maps_url text,
  add column if not exists highlights text[] not null default '{}',
  add column if not exists pricing_options jsonb not null default '[]'::jsonb,
  add column if not exists schedule_config jsonb;

alter table public.listings
  drop constraint if exists listings_google_maps_url_safe;
alter table public.listings
  add constraint listings_google_maps_url_safe
  check (
    google_maps_url is null
    or btrim(google_maps_url) = ''
    or google_maps_url ~ '^https://[^\s]+$'
  );

create or replace function public.listing_pricing_options_are_valid(p_options jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select jsonb_typeof(p_options) = 'array'
    and coalesce(
      (
        select bool_and(
          jsonb_typeof(opt) = 'object'
          and jsonb_typeof(opt -> 'id') = 'string'
          and length(btrim(opt ->> 'id')) > 0
          and jsonb_typeof(opt -> 'name') = 'string'
          and length(btrim(opt ->> 'name')) > 0
          and case
            when jsonb_typeof(opt -> 'price') = 'number'
              then (opt ->> 'price')::numeric >= 0
            else false
          end
          and case
            when jsonb_typeof(opt -> 'seatsPerUnit') = 'number'
              then (opt ->> 'seatsPerUnit')::numeric >= 1
               and (opt ->> 'seatsPerUnit')::numeric = trunc((opt ->> 'seatsPerUnit')::numeric)
            else false
          end
          and (
            not (opt ? 'description')
            or jsonb_typeof(opt -> 'description') in ('string', 'null')
          )
        )
        and count(*) = count(distinct (opt ->> 'id'))
        from jsonb_array_elements(
          case when jsonb_typeof(p_options) = 'array' then p_options else '[]'::jsonb end
        ) as opt
      ),
      true
    );
$$;

alter table public.listings
  drop constraint if exists listings_pricing_options_valid;
alter table public.listings
  add constraint listings_pricing_options_valid
  check (public.listing_pricing_options_are_valid(pricing_options));

alter table public.listings
  drop constraint if exists listings_schedule_config_object;
alter table public.listings
  add constraint listings_schedule_config_object
  check (schedule_config is null or jsonb_typeof(schedule_config) = 'object');

alter table public.listings
  drop constraint if exists listings_cancellation_policy_check;
alter table public.listings
  add constraint listings_cancellation_policy_check
  check (cancellation_policy in ('free_24h', 'reschedule_48h', 'non_refundable'));

-- Paid check across base price and package pricing_options
create or replace function public.listing_has_paid_pricing(
  p_price integer,
  p_pricing_options jsonb
)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_price, 0) > 0
    or exists (
      select 1
      from jsonb_array_elements(
        case
          when jsonb_typeof(p_pricing_options) = 'array' then p_pricing_options
          else '[]'::jsonb
        end
      ) as opt
      where case
        when jsonb_typeof(opt -> 'price') = 'number'
          then (opt ->> 'price')::numeric > 0
        else false
      end
    );
$$;

-- Update publish gate: drafts ('paused') stay allowed with minimal fields; published paid listings accept Studio default PromptPay QR
create or replace function public.enforce_listing_publish_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_studio_status text;
  v_studio_default_qr text;
  v_effective_qr text;
begin
  if length(btrim(coalesce(new.title, ''))) = 0 then
    raise exception 'Listing title cannot be empty'
      using errcode = '23514';
  end if;

  if new.status = 'published' then
    select s.verification_status, s.default_promptpay_qr_url
      into v_studio_status, v_studio_default_qr
      from public.studios s
     where s.id = new.studio_id;

    if v_studio_status is null then
      raise exception 'Forbidden: studio not found for listing publish'
        using errcode = '42501';
    end if;

    if public.listing_has_paid_pricing(new.price, new.pricing_options) then
      if v_studio_status is distinct from 'approved' then
        raise exception 'Forbidden: studio must have approved Host Verification before publishing a paid listing (current status: %)',
          coalesce(v_studio_status, 'missing')
          using errcode = '42501';
      end if;

      v_effective_qr := coalesce(
        nullif(btrim(new.promptpay_qr_url), ''),
        nullif(btrim(v_studio_default_qr), '')
      );

      if v_effective_qr is null then
        raise exception 'Paid listings (price > 0) require a Static PromptPay QR before publishing'
          using errcode = '23514';
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- Keep public free-listing RLS visibility aligned with listing_has_paid_pricing()
create or replace function public.studio_has_published_free_listing(p_studio_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.listings l
    where l.studio_id = p_studio_id
      and l.status = 'published'
      and not public.listing_has_paid_pricing(l.price, l.pricing_options)
  );
$$;

drop policy if exists listings_select_anon on public.listings;
create policy listings_select_anon
  on public.listings
  for select
  to anon
  using (
    status = 'published'
    and (
      not public.listing_has_paid_pricing(price, pricing_options)
      or exists (
        select 1
        from public.studios s
        where s.id = listings.studio_id
          and s.verification_status = 'approved'
      )
    )
  );

drop policy if exists listings_select_authenticated on public.listings;
create policy listings_select_authenticated
  on public.listings
  for select
  to authenticated
  using (
    (
      status = 'published'
      and (
        not public.listing_has_paid_pricing(price, pricing_options)
        or exists (
          select 1
          from public.studios s
          where s.id = listings.studio_id
            and s.verification_status = 'approved'
        )
      )
    )
    or exists (
      select 1
      from public.studios s
      where s.id = listings.studio_id
        and s.owner_id = (select auth.uid())
    )
    or (select public.is_admin())
  );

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
  l.created_at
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

drop policy if exists sessions_select_anon on public.sessions;
create policy sessions_select_anon
  on public.sessions
  for select
  to anon
  using (
    status <> 'cancelled'
    and exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and l.status = 'published'
        and (
          not public.listing_has_paid_pricing(l.price, l.pricing_options)
          or s.verification_status = 'approved'
        )
    )
  );

drop policy if exists sessions_select_authenticated on public.sessions;
create policy sessions_select_authenticated
  on public.sessions
  for select
  to authenticated
  using (
    (
      status <> 'cancelled'
      and exists (
        select 1
        from public.listings l
        join public.studios s on s.id = l.studio_id
        where l.id = sessions.listing_id
          and l.status = 'published'
          and (
            not public.listing_has_paid_pricing(l.price, l.pricing_options)
            or s.verification_status = 'approved'
          )
      )
    )
    or exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = sessions.listing_id
        and s.owner_id = (select auth.uid())
    )
    or (select public.is_admin())
    or exists (
      select 1
      from public.bookings b
      where b.session_id = sessions.id
        and b.guest_user_id = (select auth.uid())
    )
  );

drop policy if exists reviews_select_anon on public.reviews;
create policy reviews_select_anon
  on public.reviews
  for select
  to anon
  using (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = reviews.listing_id
        and l.status = 'published'
        and (
          not public.listing_has_paid_pricing(l.price, l.pricing_options)
          or s.verification_status = 'approved'
        )
    )
  );

drop policy if exists reviews_select_authenticated on public.reviews;
create policy reviews_select_authenticated
  on public.reviews
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = reviews.listing_id
        and l.status = 'published'
        and (
          not public.listing_has_paid_pricing(l.price, l.pricing_options)
          or s.verification_status = 'approved'
        )
    )
    or (select auth.uid()) = user_id
    or exists (
      select 1
      from public.listings l
      join public.studios s on s.id = l.studio_id
      where l.id = reviews.listing_id
        and s.owner_id = (select auth.uid())
    )
    or (select public.is_admin())
  );

-- 3. public.bookings package snapshot + reschedule_48h cancellation snapshot support
alter table public.bookings
  add column if not exists selected_options jsonb not null default '[]'::jsonb;

alter table public.bookings
  drop constraint if exists bookings_selected_options_array;
alter table public.bookings
  add constraint bookings_selected_options_array
  check (jsonb_typeof(selected_options) = 'array');

alter table public.bookings
  drop constraint if exists bookings_cancellation_policy_snapshot_check;
alter table public.bookings
  add constraint bookings_cancellation_policy_snapshot_check
  check (cancellation_policy_snapshot in ('free_24h', 'reschedule_48h', 'non_refundable'));

-- Shared server-side validator for selected package options (never trusts client prices or seatsPerUnit)
create or replace function public.resolve_booking_selected_options(
  p_selected_options jsonb,
  p_listing_pricing_options jsonb
)
returns table (
  selected_options jsonb,
  total_seats integer,
  subtotal integer
)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_item jsonb;
  v_opt_id text;
  v_qty_num numeric;
  v_qty integer;
  v_seen_ids text[] := '{}';
  v_listing_opt jsonb;
  v_unit_price integer;
  v_seats_per_unit integer;
  v_snapshot jsonb := '[]'::jsonb;
  v_total_seats integer := 0;
  v_subtotal integer := 0;
begin
  if jsonb_typeof(p_selected_options) <> 'array' then
    raise exception 'Selected options must be a JSON array'
      using errcode = '22023';
  end if;

  if jsonb_array_length(p_selected_options) = 0 then
    return query select '[]'::jsonb, 0, 0;
    return;
  end if;

  if p_listing_pricing_options is null
     or jsonb_typeof(p_listing_pricing_options) <> 'array'
     or jsonb_array_length(p_listing_pricing_options) = 0 then
    raise exception 'This listing does not define package pricing options'
      using errcode = '22023';
  end if;

  for v_item in
    select elem from jsonb_array_elements(p_selected_options) as elem
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each selected option must be a JSON object'
        using errcode = '22023';
    end if;

    if jsonb_typeof(v_item -> 'id') <> 'string' then
      raise exception 'Each selected option requires a string id'
        using errcode = '22023';
    end if;

    v_opt_id := nullif(btrim(v_item ->> 'id'), '');
    if v_opt_id is null then
      raise exception 'Each selected option requires a non-empty id'
        using errcode = '22023';
    end if;

    if v_opt_id = any(v_seen_ids) then
      raise exception 'Duplicate pricing option selected: %', v_opt_id
        using errcode = '22023';
    end if;
    v_seen_ids := array_append(v_seen_ids, v_opt_id);

    if jsonb_typeof(v_item -> 'quantity') <> 'number' then
      raise exception 'Option quantity must be a positive integer'
        using errcode = '22023';
    end if;

    v_qty_num := (v_item ->> 'quantity')::numeric;
    if v_qty_num < 1 or v_qty_num <> trunc(v_qty_num) then
      raise exception 'Option quantity must be a positive integer'
        using errcode = '22023';
    end if;
    v_qty := v_qty_num::integer;

    select opt
      into v_listing_opt
      from jsonb_array_elements(p_listing_pricing_options) as opt
     where opt ->> 'id' = v_opt_id
     limit 1;

    if not found then
      raise exception 'Invalid pricing option selected: %', v_opt_id
        using errcode = '22023';
    end if;

    v_unit_price := round((v_listing_opt ->> 'price')::numeric)::integer;
    v_seats_per_unit := trunc((v_listing_opt ->> 'seatsPerUnit')::numeric)::integer;

    v_snapshot := v_snapshot || jsonb_build_array(
      jsonb_build_object(
        'id', v_opt_id,
        'name', v_listing_opt ->> 'name',
        'unitPrice', v_unit_price,
        'seatsPerUnit', v_seats_per_unit,
        'quantity', v_qty
      )
    );
    v_total_seats := v_total_seats + (v_qty * v_seats_per_unit);
    v_subtotal := v_subtotal + (v_qty * v_unit_price);
  end loop;

  return query select v_snapshot, v_total_seats, v_subtotal;
end;
$$;

revoke all on function public.resolve_booking_selected_options(jsonb, jsonb) from public, anon, authenticated;

-- 4. Update booking RPCs with optional p_selected_options jsonb default null (drop old signatures to avoid overload ambiguity)
drop function if exists public.create_free_booking(uuid, integer, integer, text, text, text);

create function public.create_free_booking(
  p_session_id uuid,
  p_adults integer,
  p_youths integer,
  p_guest_name text,
  p_guest_contact text,
  p_guest_note text default null,
  p_selected_options jsonb default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_adults integer := coalesce(p_adults, 0);
  v_youths integer := coalesce(p_youths, 0);
  v_seats integer := v_adults + v_youths;
  v_has_selected_options boolean := false;
  v_selected_options jsonb := '[]'::jsonb;
  v_subtotal integer := 0;
  v_guest_name text := trim(coalesce(p_guest_name, ''));
  v_guest_contact text := trim(coalesce(p_guest_contact, ''));
  v_guest_note text := nullif(trim(coalesce(p_guest_note, '')), '');
  v_session record;
  v_resolved record;
  v_new_booked_seats integer;
  v_ticket_code text;
  v_booking public.bookings;
begin
  if v_user_id is null then
    raise exception 'Authentication required to create a booking'
      using errcode = '42501';
  end if;

  perform public.assert_booking_rate_limit(v_user_id);

  if p_selected_options is not null then
    if jsonb_typeof(p_selected_options) <> 'array' then
      raise exception 'Selected options must be a JSON array'
        using errcode = '22023';
    end if;
    v_has_selected_options := jsonb_array_length(p_selected_options) > 0;
  end if;

  if not v_has_selected_options and (v_adults < 0 or v_youths < 0 or v_seats < 1) then
    raise exception 'At least one guest seat is required'
      using errcode = '22023';
  end if;

  if v_guest_contact = '' then
    raise exception 'Guest phone number or LINE ID is required'
      using errcode = '22023';
  end if;

  if v_guest_name = '' then
    select coalesce(
             nullif(trim(p.display_name), ''),
             nullif(trim(p.email), ''),
             'Guest'
           )
      into v_guest_name
      from public.profiles p
     where p.id = v_user_id;

    v_guest_name := coalesce(nullif(trim(v_guest_name), ''), 'Guest');
  end if;

  -- Lock the target Session row exclusively to serialize concurrent seat claims
  select
    s.id as session_id,
    s.listing_id,
    s.starts_at,
    s.capacity,
    s.booked_seats,
    s.status as session_status,
    l.studio_id,
    l.status as listing_status,
    l.price as listing_price,
    l.pricing_options,
    l.cancellation_policy,
    st.verification_status
  into v_session
  from public.sessions s
  join public.listings l on l.id = s.listing_id
  join public.studios st on st.id = l.studio_id
  where s.id = p_session_id
  for update of s;

  if not found then
    raise exception 'Session not found'
      using errcode = 'P0002';
  end if;

  if v_session.listing_status <> 'published' then
    raise exception 'This listing is not currently open for bookings'
      using errcode = '22023';
  end if;

  if v_has_selected_options then
    select r.selected_options, r.total_seats, r.subtotal
      into v_resolved
      from public.resolve_booking_selected_options(p_selected_options, v_session.pricing_options) r;

    v_selected_options := v_resolved.selected_options;
    v_seats := v_resolved.total_seats;
    v_subtotal := v_resolved.subtotal;
    v_adults := v_seats;
    v_youths := 0;

    if v_seats < 1 then
      raise exception 'At least one guest seat is required'
        using errcode = '22023';
    end if;

    if v_subtotal <> 0 then
      raise exception 'Paid listings (price > 0) require PromptPay checkout'
        using errcode = '22023';
    end if;
  elsif v_session.listing_price <> 0 then
    raise exception 'Paid listings (price > 0) require PromptPay checkout'
      using errcode = '22023';
  end if;

  if v_session.session_status <> 'open' then
    raise exception 'This session is sold out or no longer open'
      using errcode = 'P0001';
  end if;

  if v_session.starts_at <= now() then
    raise exception 'This session has already started'
      using errcode = '22023';
  end if;

  if v_session.booked_seats + v_seats > v_session.capacity then
    raise exception 'Not enough seats left for this session (% remaining)',
      greatest(0, v_session.capacity - v_session.booked_seats)
      using errcode = 'P0001';
  end if;

  v_new_booked_seats := v_session.booked_seats + v_seats;

  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when v_new_booked_seats >= capacity then 'full'
           else status
         end
   where id = p_session_id;

  v_ticket_code := public.generate_ticket_code();

  insert into public.bookings (
    ticket_code,
    session_id,
    listing_id,
    studio_id,
    guest_user_id,
    guest_name,
    guest_contact,
    guest_note,
    adults,
    youths,
    unit_price_snapshot,
    youth_price_snapshot,
    subtotal,
    total,
    selected_options,
    cancellation_policy_snapshot,
    payment_method,
    is_walk_in,
    status
  )
  values (
    v_ticket_code,
    p_session_id,
    v_session.listing_id,
    v_session.studio_id,
    v_user_id,
    v_guest_name,
    v_guest_contact,
    v_guest_note,
    v_adults,
    v_youths,
    0,
    0,
    0,
    0,
    v_selected_options,
    v_session.cancellation_policy,
    'free',
    false,
    'confirmed'
  )
  returning * into v_booking;

  update public.profiles
     set contact_phone_or_line = v_guest_contact
   where id = v_user_id
     and (contact_phone_or_line is null or trim(contact_phone_or_line) = '');

  return v_booking;
end;
$$;

revoke all on function public.create_free_booking(uuid, integer, integer, text, text, text, jsonb) from public, anon;
grant execute on function public.create_free_booking(uuid, integer, integer, text, text, text, jsonb) to authenticated;

drop function if exists public.create_paid_booking(uuid, integer, integer, text, text, text, text);

create function public.create_paid_booking(
  p_session_id uuid,
  p_adults integer,
  p_youths integer,
  p_guest_name text,
  p_guest_contact text,
  p_transfer_slip_path text,
  p_guest_note text default null,
  p_selected_options jsonb default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_adults integer := coalesce(p_adults, 0);
  v_youths integer := coalesce(p_youths, 0);
  v_seats integer := v_adults + v_youths;
  v_has_selected_options boolean := false;
  v_selected_options jsonb := '[]'::jsonb;
  v_guest_name text := trim(coalesce(p_guest_name, ''));
  v_guest_contact text := trim(coalesce(p_guest_contact, ''));
  v_guest_note text := nullif(trim(coalesce(p_guest_note, '')), '');
  v_slip_path text := trim(coalesce(p_transfer_slip_path, ''));
  v_session record;
  v_resolved record;
  v_effective_qr_url text;
  v_unit_price integer;
  v_youth_price integer;
  v_subtotal integer;
  v_new_booked_seats integer;
  v_ticket_code text;
  v_booking public.bookings;
begin
  if v_user_id is null then
    raise exception 'Authentication required to create a booking'
      using errcode = '42501';
  end if;

  perform public.assert_booking_rate_limit(v_user_id);

  if p_selected_options is not null then
    if jsonb_typeof(p_selected_options) <> 'array' then
      raise exception 'Selected options must be a JSON array'
        using errcode = '22023';
    end if;
    v_has_selected_options := jsonb_array_length(p_selected_options) > 0;
  end if;

  if not v_has_selected_options and (v_adults < 0 or v_youths < 0 or v_seats < 1) then
    raise exception 'At least one guest seat is required'
      using errcode = '22023';
  end if;

  if v_guest_contact = '' then
    raise exception 'Guest phone number or LINE ID is required'
      using errcode = '22023';
  end if;

  if v_slip_path = '' then
    raise exception 'A Transfer Slip upload is required'
      using errcode = '22023';
  end if;

  if left(v_slip_path, length(v_user_id::text) + 1) <> v_user_id::text || '/' then
    raise exception 'Transfer Slip must be uploaded to your own private folder'
      using errcode = '42501';
  end if;

  if v_guest_name = '' then
    select coalesce(
             nullif(trim(p.display_name), ''),
             nullif(trim(p.email), ''),
             'Guest'
           )
      into v_guest_name
      from public.profiles p
     where p.id = v_user_id;

    v_guest_name := coalesce(nullif(trim(v_guest_name), ''), 'Guest');
  end if;

  -- Lock the target Session row exclusively to serialize concurrent Seat Holds
  select
    s.id as session_id,
    s.listing_id,
    s.starts_at,
    s.capacity,
    s.booked_seats,
    s.status as session_status,
    l.studio_id,
    l.status as listing_status,
    l.price as listing_price,
    l.youth_allowed,
    l.youth_price as listing_youth_price,
    l.pricing_options,
    l.promptpay_qr_url,
    l.cancellation_policy,
    st.verification_status,
    st.default_promptpay_qr_url
  into v_session
  from public.sessions s
  join public.listings l on l.id = s.listing_id
  join public.studios st on st.id = l.studio_id
  where s.id = p_session_id
  for update of s;

  if not found then
    raise exception 'Session not found'
      using errcode = 'P0002';
  end if;

  if v_session.verification_status <> 'approved' then
    raise exception 'This studio is not verified for public bookings'
      using errcode = '42501';
  end if;

  if v_session.listing_status <> 'published' then
    raise exception 'This listing is not currently open for bookings'
      using errcode = '22023';
  end if;

  if v_has_selected_options then
    select r.selected_options, r.total_seats, r.subtotal
      into v_resolved
      from public.resolve_booking_selected_options(p_selected_options, v_session.pricing_options) r;

    v_selected_options := v_resolved.selected_options;
    v_seats := v_resolved.total_seats;
    v_subtotal := v_resolved.subtotal;
    v_adults := v_seats;
    v_youths := 0;
    v_unit_price := v_session.listing_price;
    v_youth_price := 0;

    if v_seats < 1 then
      raise exception 'At least one guest seat is required'
        using errcode = '22023';
    end if;

    if v_subtotal <= 0 then
      raise exception 'Free listings (price = 0) do not use PromptPay checkout'
        using errcode = '22023';
    end if;
  else
    if v_session.listing_price <= 0 then
      raise exception 'Free listings (price = 0) do not use PromptPay checkout'
        using errcode = '22023';
    end if;

    if v_youths > 0 and not v_session.youth_allowed then
      raise exception 'This listing does not allow youth guests'
        using errcode = '22023';
    end if;

    -- Server-side THB pricing (never trust client totals)
    v_unit_price := v_session.listing_price;
    v_youth_price := case
      when v_session.youth_allowed then v_session.listing_youth_price
      else 0
    end;
    v_subtotal := v_adults * v_unit_price + v_youths * v_youth_price;
  end if;

  v_effective_qr_url := coalesce(
    nullif(trim(v_session.promptpay_qr_url), ''),
    nullif(trim(v_session.default_promptpay_qr_url), '')
  );

  if v_effective_qr_url is null then
    raise exception 'This host has not set up a Static PromptPay QR'
      using errcode = '22023';
  end if;

  if v_session.session_status <> 'open' then
    raise exception 'This session is sold out or no longer open'
      using errcode = 'P0001';
  end if;

  if v_session.starts_at <= now() then
    raise exception 'This session has already started'
      using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.bookings b
     where b.session_id = p_session_id
       and b.guest_user_id = v_user_id
       and b.status = 'pending_verification'
  ) then
    raise exception 'You already have a booking awaiting host verification for this session'
      using errcode = '23505';
  end if;

  if v_session.booked_seats + v_seats > v_session.capacity then
    raise exception 'Not enough seats left for this session (% remaining)',
      greatest(0, v_session.capacity - v_session.booked_seats)
      using errcode = 'P0001';
  end if;

  v_new_booked_seats := v_session.booked_seats + v_seats;

  -- Immediate Seat Hold (no timer-based expiry — ADR 0003)
  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when v_new_booked_seats >= capacity then 'full'
           else status
         end
   where id = p_session_id;

  v_ticket_code := public.generate_ticket_code();

  insert into public.bookings (
    ticket_code,
    session_id,
    listing_id,
    studio_id,
    guest_user_id,
    guest_name,
    guest_contact,
    guest_note,
    adults,
    youths,
    unit_price_snapshot,
    youth_price_snapshot,
    subtotal,
    total,
    selected_options,
    cancellation_policy_snapshot,
    payment_method,
    transfer_slip_path,
    is_walk_in,
    status
  )
  values (
    v_ticket_code,
    p_session_id,
    v_session.listing_id,
    v_session.studio_id,
    v_user_id,
    v_guest_name,
    v_guest_contact,
    v_guest_note,
    v_adults,
    v_youths,
    v_unit_price,
    v_youth_price,
    v_subtotal,
    v_subtotal,
    v_selected_options,
    v_session.cancellation_policy,
    'promptpay',
    v_slip_path,
    false,
    'pending_verification'
  )
  returning * into v_booking;

  update public.profiles
     set contact_phone_or_line = v_guest_contact
   where id = v_user_id
     and (contact_phone_or_line is null or trim(contact_phone_or_line) = '');

  return v_booking;
end;
$$;

revoke all on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb) from public, anon;
grant execute on function public.create_paid_booking(uuid, integer, integer, text, text, text, text, jsonb) to authenticated;

drop function if exists public.host_add_walk_in_guest(uuid, text, text, integer, integer, text, boolean);

create function public.host_add_walk_in_guest(
  p_session_id uuid,
  p_guest_name text,
  p_guest_contact text,
  p_adults integer,
  p_youths integer,
  p_guest_note text default null,
  p_check_in_now boolean default false,
  p_selected_options jsonb default null
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_guest_name text := trim(coalesce(p_guest_name, ''));
  v_guest_contact text := trim(coalesce(p_guest_contact, ''));
  v_guest_note text := nullif(trim(coalesce(p_guest_note, '')), '');
  v_adults integer := coalesce(p_adults, 0);
  v_youths integer := coalesce(p_youths, 0);
  v_seats integer := v_adults + v_youths;
  v_has_selected_options boolean := false;
  v_selected_options jsonb := '[]'::jsonb;
  v_check_in_now boolean := coalesce(p_check_in_now, false);
  v_session record;
  v_resolved record;
  v_unit_price integer;
  v_youth_price integer;
  v_subtotal integer;
  v_new_booked_seats integer;
  v_ticket_code text;
  v_booking public.bookings;
begin
  if v_user_id is null then
    raise exception 'Authentication required to add a walk-in guest'
      using errcode = '42501';
  end if;

  if v_guest_name = '' then
    raise exception 'Guest name is required'
      using errcode = '22023';
  end if;

  if p_selected_options is not null then
    if jsonb_typeof(p_selected_options) <> 'array' then
      raise exception 'Selected options must be a JSON array'
        using errcode = '22023';
    end if;
    v_has_selected_options := jsonb_array_length(p_selected_options) > 0;
  end if;

  if not v_has_selected_options and (v_adults < 0 or v_youths < 0 or v_seats < 1) then
    raise exception 'At least one guest seat is required'
      using errcode = '22023';
  end if;

  -- Lock Session row exclusively to serialize seat capacity updates
  select
    s.id as session_id,
    s.listing_id,
    s.capacity,
    s.booked_seats,
    s.status as session_status,
    l.studio_id,
    l.price as listing_price,
    l.youth_allowed,
    l.youth_price as listing_youth_price,
    l.pricing_options,
    l.cancellation_policy,
    st.owner_id
  into v_session
  from public.sessions s
  join public.listings l on l.id = s.listing_id
  join public.studios st on st.id = l.studio_id
  where s.id = p_session_id
  for update of s;

  if not found then
    raise exception 'Session not found'
      using errcode = 'P0002';
  end if;

  if v_session.owner_id is distinct from v_user_id then
    raise exception 'Forbidden: only the owning studio host can add walk-in guests'
      using errcode = '42501';
  end if;

  if v_session.session_status = 'cancelled' then
    raise exception 'Cannot add a walk-in guest to a cancelled session'
      using errcode = '22023';
  end if;

  if v_has_selected_options then
    select r.selected_options, r.total_seats, r.subtotal
      into v_resolved
      from public.resolve_booking_selected_options(p_selected_options, v_session.pricing_options) r;

    v_selected_options := v_resolved.selected_options;
    v_seats := v_resolved.total_seats;
    v_subtotal := v_resolved.subtotal;
    v_adults := v_seats;
    v_youths := 0;
    v_unit_price := v_session.listing_price;
    v_youth_price := 0;

    if v_seats < 1 then
      raise exception 'At least one guest seat is required'
        using errcode = '22023';
    end if;
  else
    if v_youths > 0 and not v_session.youth_allowed then
      raise exception 'This listing does not allow youth guests'
        using errcode = '22023';
    end if;

    v_unit_price := v_session.listing_price;
    v_youth_price := case
      when v_session.youth_allowed then v_session.listing_youth_price
      else 0
    end;
    v_subtotal := v_adults * v_unit_price + v_youths * v_youth_price;
  end if;

  if v_session.booked_seats + v_seats > v_session.capacity then
    raise exception 'Not enough seats left for this session (% remaining)',
      greatest(0, v_session.capacity - v_session.booked_seats)
      using errcode = 'P0001';
  end if;

  v_new_booked_seats := v_session.booked_seats + v_seats;

  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when v_new_booked_seats >= capacity then 'full'
           else status
         end,
         updated_at = now()
   where id = p_session_id;

  v_ticket_code := public.generate_ticket_code();

  insert into public.bookings (
    ticket_code,
    session_id,
    listing_id,
    studio_id,
    guest_user_id,
    guest_name,
    guest_contact,
    guest_note,
    adults,
    youths,
    unit_price_snapshot,
    youth_price_snapshot,
    subtotal,
    total,
    selected_options,
    cancellation_policy_snapshot,
    payment_method,
    is_walk_in,
    status,
    checked_in_at
  )
  values (
    v_ticket_code,
    p_session_id,
    v_session.listing_id,
    v_session.studio_id,
    null,
    v_guest_name,
    v_guest_contact,
    v_guest_note,
    v_adults,
    v_youths,
    v_unit_price,
    v_youth_price,
    v_subtotal,
    v_subtotal,
    v_selected_options,
    v_session.cancellation_policy,
    'walk_in',
    true,
    case when v_check_in_now then 'checked_in' else 'confirmed' end,
    case when v_check_in_now then now() else null end
  )
  returning * into v_booking;

  return v_booking;
end;
$$;

revoke all on function public.host_add_walk_in_guest(uuid, text, text, integer, integer, text, boolean, jsonb) from public, anon;
grant execute on function public.host_add_walk_in_guest(uuid, text, text, integer, integer, text, boolean, jsonb) to authenticated;

-- 5. Update guest_cancel_booking to return a clear reschedule instruction for 'reschedule_48h'
create or replace function public.guest_cancel_booking(
  p_booking_id uuid
)
returns public.bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_lookup record;
  v_session record;
  v_booking public.bookings;
  v_new_booked_seats integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required to cancel a booking'
      using errcode = '42501';
  end if;

  select b.id, b.session_id, b.guest_user_id
    into v_lookup
    from public.bookings b
   where b.id = p_booking_id;

  if not found then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_lookup.guest_user_id is distinct from v_user_id then
    raise exception 'Forbidden: only the booking guest can cancel this booking'
      using errcode = '42501';
  end if;

  -- Lock Session before Booking to match create_* / host_reject_booking lock ordering
  select s.id, s.starts_at, s.capacity, s.booked_seats, s.status
    into v_session
    from public.sessions s
   where s.id = v_lookup.session_id
   for update;

  if not found then
    raise exception 'Session not found'
      using errcode = 'P0002';
  end if;

  select b.*
    into v_booking
    from public.bookings b
   where b.id = p_booking_id
   for update;

  if not found then
    raise exception 'Booking not found'
      using errcode = 'P0002';
  end if;

  if v_booking.status not in ('pending_verification', 'confirmed') then
    raise exception 'Only upcoming bookings can be cancelled (current status: %)',
      v_booking.status
      using errcode = '22023';
  end if;

  -- Enforce immutable snapshotted Cancellation Policy (never re-read listings.cancellation_policy)
  if v_booking.cancellation_policy_snapshot = 'reschedule_48h' then
    raise exception 'Self-cancellation is not available under the 48-hour reschedule policy; please contact the host at least 48 hours before the session starts'
      using errcode = '22023';
  end if;

  if v_booking.cancellation_policy_snapshot = 'non_refundable'
     or v_booking.cancellation_policy_snapshot <> 'free_24h' then
    raise exception 'This booking is non-refundable under its cancellation policy'
      using errcode = '22023';
  end if;

  if v_session.starts_at <= now() + interval '24 hours' then
    raise exception 'Free cancellation is only available more than 24 hours before the session starts'
      using errcode = '22023';
  end if;

  v_new_booked_seats := greatest(0, v_session.booked_seats - v_booking.seat_count);

  update public.sessions
     set booked_seats = v_new_booked_seats,
         status = case
           when status = 'full' and v_new_booked_seats < capacity then 'open'
           else status
         end,
         updated_at = now()
   where id = v_session.id;

  update public.bookings
     set status = case
           when v_booking.total > 0 then 'cancelled_refund_pending'
           else 'cancelled'
         end,
         cancelled_at = now(),
         updated_at = now()
   where id = p_booking_id
   returning * into v_booking;

  return v_booking;
end;
$$;

revoke all on function public.guest_cancel_booking(uuid) from public, anon;
grant execute on function public.guest_cancel_booking(uuid) to authenticated;
