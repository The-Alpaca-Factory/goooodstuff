-- #660: the language a User chose, so the choice follows them to another device (ADR 0020).
alter table public.profiles
  add column if not exists language text;

alter table public.profiles drop constraint if exists profiles_language_check;
alter table public.profiles add constraint profiles_language_check
  check (language in ('en', 'th'));
