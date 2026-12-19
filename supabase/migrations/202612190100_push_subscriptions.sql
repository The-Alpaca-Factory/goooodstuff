-- #450: Push Subscriptions, one row per device. Additive only: a new table and one function, so the live frontend is unaffected.
-- A User reads and deletes only their own rows. Saving goes through save_push_subscription, because a phone that
-- changes owner must move its row (the endpoint is unique), and RLS would hide the old owner's row from the new one.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_label text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  constraint push_subscriptions_endpoint_https check (endpoint ~ '^https://'),
  constraint push_subscriptions_endpoint_length check (length(endpoint) <= 2048),
  constraint push_subscriptions_keys_present check (length(p256dh) between 1 and 256 and length(auth) between 1 and 256),
  constraint push_subscriptions_label_length check (device_label is null or length(device_label) <= 100)
);

create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users read their own push subscriptions" on public.push_subscriptions;
create policy "Users read their own push subscriptions"
  on public.push_subscriptions for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users delete their own push subscriptions" on public.push_subscriptions;
create policy "Users delete their own push subscriptions"
  on public.push_subscriptions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.push_subscriptions from anon, authenticated;
grant select, delete on table public.push_subscriptions to authenticated;
grant all on table public.push_subscriptions to service_role;

create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device_label text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_label text := nullif(trim(coalesce(p_device_label, '')), '');
  v_owner uuid;
  v_p256dh text;
  v_auth text;
begin
  if v_user_id is null then
    raise exception 'Authentication required to save a push subscription'
      using errcode = '42501';
  end if;

  -- Two attempts: a simultaneous first save of the same endpoint can win the insert, and the second pass then finds its row
  for attempt in 1..2 loop
    select user_id, p256dh, auth
      into v_owner, v_p256dh, v_auth
      from public.push_subscriptions
     where endpoint = p_endpoint
       for update;

    if not found then
      begin
        insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device_label)
        values (v_user_id, p_endpoint, p_p256dh, p_auth, v_label);
        return;
      exception when unique_violation then
        continue;
      end;
    end if;

    -- The owner may refresh their own keys. Only the browser that owns a subscription knows its keys, so a move
    -- to another User needs the stored keys: a User who merely learns an endpoint cannot take it over.
    if v_owner is distinct from v_user_id
       and (v_p256dh is distinct from p_p256dh or v_auth is distinct from p_auth) then
      raise exception 'push_endpoint_conflict'
        using errcode = 'PT409',
              hint = 'This endpoint is saved with different keys.';
    end if;

    update public.push_subscriptions
       set user_id = v_user_id,
           p256dh = p_p256dh,
           auth = p_auth,
           device_label = v_label,
           created_at = case when v_owner = v_user_id then created_at else now() end,
           last_used_at = null
     where endpoint = p_endpoint;
    return;
  end loop;

  raise exception 'push_endpoint_conflict'
    using errcode = 'PT409', hint = 'Try again.';
end;
$$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
