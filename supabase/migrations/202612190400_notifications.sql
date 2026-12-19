-- #559: one Notification row per recipient of each Booking and Host Verification event. Additive only: a new table,
-- trigger functions and two RPCs, so the live frontend is unaffected. Triggers write the rows, so every path (RPCs,
-- Slip Check, manual fixes) is covered. A row holds references only; the screen builds the text.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  event text not null
    check (
      event in (
        'slip_uploaded',
        'booking_approved',
        'booking_rejected',
        'guest_cancelled',
        'session_cancelled',
        'booking_refunded',
        'host_approved',
        'host_rejected'
      )
    ),
  booking_id uuid references public.bookings(id) on delete set null,
  studio_id uuid references public.studios(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists notifications_recipient_unread_idx
  on public.notifications (recipient_id, created_at desc)
  where read_at is null;

create index if not exists notifications_recipient_created_idx
  on public.notifications (recipient_id, created_at desc);

create index if not exists notifications_booking_id_idx on public.notifications (booking_id);
create index if not exists notifications_studio_id_idx on public.notifications (studio_id);

alter table public.notifications enable row level security;

drop policy if exists "Users read their own notifications" on public.notifications;
create policy "Users read their own notifications"
  on public.notifications for select
  to authenticated
  using ((select auth.uid()) = recipient_id);

revoke all on table public.notifications from anon, authenticated;
grant select on table public.notifications to authenticated;
grant all on table public.notifications to service_role;

create or replace function public.write_booking_notifications()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_session_status text;
begin
  select owner_id into v_owner_id from public.studios where id = new.studio_id;

  if tg_op = 'INSERT' then
    if new.status = 'pending_verification' and v_owner_id is not null then
      insert into public.notifications (recipient_id, event, booking_id, studio_id)
      values (v_owner_id, 'slip_uploaded', new.id, new.studio_id);
    end if;
    return null;
  end if;

  if new.slip_replaced_at is not null
     and new.slip_replaced_at is distinct from old.slip_replaced_at
     and v_owner_id is not null then
    insert into public.notifications (recipient_id, event, booking_id, studio_id)
    values (v_owner_id, 'slip_uploaded', new.id, new.studio_id);
  end if;

  if new.status is distinct from old.status then
    if new.status = 'confirmed' and old.status = 'pending_verification' then
      if new.guest_user_id is not null then
        insert into public.notifications (recipient_id, event, booking_id, studio_id)
        values (new.guest_user_id, 'booking_approved', new.id, new.studio_id);
      end if;
    elsif new.status = 'rejected' then
      if new.guest_user_id is not null then
        insert into public.notifications (recipient_id, event, booking_id, studio_id)
        values (new.guest_user_id, 'booking_rejected', new.id, new.studio_id);
      end if;
    elsif new.status in ('cancelled', 'cancelled_refund_pending') then
      -- host_cancel_session cancels the Session before its Bookings, so a cancelled Session means the Host cancelled
      select status into v_session_status from public.sessions where id = new.session_id;
      if v_session_status = 'cancelled' then
        if new.guest_user_id is not null then
          insert into public.notifications (recipient_id, event, booking_id, studio_id)
          values (new.guest_user_id, 'session_cancelled', new.id, new.studio_id);
        end if;
      elsif v_owner_id is not null then
        insert into public.notifications (recipient_id, event, booking_id, studio_id)
        values (v_owner_id, 'guest_cancelled', new.id, new.studio_id);
      end if;
    elsif new.status = 'refunded' then
      if new.guest_user_id is not null then
        insert into public.notifications (recipient_id, event, booking_id, studio_id)
        values (new.guest_user_id, 'booking_refunded', new.id, new.studio_id);
      end if;
    end if;
  end if;

  return null;
end;
$$;

revoke all on function public.write_booking_notifications() from public, anon, authenticated;

drop trigger if exists trg_bookings_write_notifications on public.bookings;
create trigger trg_bookings_write_notifications
  after insert or update on public.bookings
  for each row execute function public.write_booking_notifications();

create or replace function public.write_studio_notifications()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.verification_status is distinct from old.verification_status
     and new.verification_status in ('approved', 'rejected') then
    insert into public.notifications (recipient_id, event, studio_id)
    values (new.owner_id, 'host_' || new.verification_status, new.id);
  end if;
  return null;
end;
$$;

revoke all on function public.write_studio_notifications() from public, anon, authenticated;

drop trigger if exists trg_studios_write_notifications on public.studios;
create trigger trg_studios_write_notifications
  after update of verification_status on public.studios
  for each row execute function public.write_studio_notifications();

create or replace function public.mark_notification_read(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications
     set read_at = now()
   where id = p_id
     and recipient_id = auth.uid()
     and read_at is null;
$$;

create or replace function public.mark_all_notifications_read()
returns void
language sql
security definer
set search_path = public
as $$
  update public.notifications
     set read_at = now()
   where recipient_id = auth.uid()
     and read_at is null;
$$;

revoke all on function public.mark_notification_read(uuid) from public, anon;
revoke all on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_notification_read(uuid) to authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated;
