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
begin
  if v_user_id is null then
    raise exception 'Authentication required to save a push subscription'
      using errcode = '42501';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device_label)
  values (v_user_id, p_endpoint, p_p256dh, p_auth, nullif(trim(coalesce(p_device_label, '')), ''))
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        device_label = excluded.device_label,
        created_at = case
          when public.push_subscriptions.user_id = excluded.user_id then public.push_subscriptions.created_at
          else now()
        end,
        last_used_at = null;
end;
$$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
