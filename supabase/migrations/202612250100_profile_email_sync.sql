-- #751: profiles.email mirrors the confirmed Auth email, and only the database writes it.

-- Auth stores the address of an unconfirmed sign-up in auth.users.email, so check email_confirmed_at.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  inferred_name text := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    ''
  );
begin
  insert into public.profiles (id, display_name, email, is_admin)
  values (
    new.id,
    inferred_name,
    case when new.email_confirmed_at is not null then nullif(new.email, '') end,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace function public.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := case when new.email_confirmed_at is not null then nullif(new.email, '') end;
begin
  update public.profiles
     set email = v_email
   where id = new.id
     and email is distinct from v_email;

  return new;
end;
$$;

-- A pending change stays in auth.users.email_change. Auth moves it to email when the User confirms.
-- Unlinking an identity changes email first and clears email_confirmed_at after, so follow both.
drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email, email_confirmed_at on auth.users
  for each row
  when (
    old.email is distinct from new.email
    or old.email_confirmed_at is distinct from new.email_confirmed_at
  )
  execute function public.sync_profile_email();

-- Not SECURITY DEFINER: current_user must be the role of the caller.
create or replace function public.protect_profile_email()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), '');
  is_privileged boolean := (
    jwt_role = 'service_role'
    or current_user in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'service_role')
  );
begin
  if not is_privileged then
    if tg_op = 'INSERT' and new.email is not null then
      raise exception 'Forbidden: cannot set email' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.email is distinct from old.email then
      raise exception 'Forbidden: cannot modify email' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_email on public.profiles;
create trigger trg_profiles_protect_email
  before insert or update on public.profiles
  for each row
  execute function public.protect_profile_email();

-- Backfill. An account that never confirmed an address gets null.
update public.profiles p
   set email = case when u.email_confirmed_at is not null then nullif(u.email, '') end
  from auth.users u
 where u.id = p.id
   and p.email is distinct from
       case when u.email_confirmed_at is not null then nullif(u.email, '') end;
