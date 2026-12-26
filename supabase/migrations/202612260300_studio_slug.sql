-- #805: every Studio gets a fixed public link name. The database sets it, so a frontend that sends none keeps working.

alter table public.studios add column slug text;

-- Same rules as Listing slugs (slugifyListingTitle)
create function public.next_studio_slug(p_name text)
returns text
language plpgsql
set search_path = public
as $$
declare
  base text := rtrim(left(btrim(regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'), '-'), 48), '-');
  candidate text;
begin
  if base = '' then
    loop
      candidate := 'studio-' || left(replace(gen_random_uuid()::text, '-', ''), 6);
      exit when not exists (select 1 from public.studios where slug = candidate);
    end loop;
    return candidate;
  end if;

  -- A trigger cannot retry after a unique violation, so inserts of one name take turns until commit
  perform pg_advisory_xact_lock(hashtextextended('studios.slug:' || base, 0));
  candidate := base;
  while exists (select 1 from public.studios where slug = candidate) loop
    candidate := base || '-' || left(replace(gen_random_uuid()::text, '-', ''), 4);
  end loop;
  return candidate;
end;
$$;

revoke all on function public.next_studio_slug(text) from public, anon, authenticated;

-- Security definer, because RLS hides other Studios' slugs from the caller. current_user is then the owner, so read the role setting.
create function public.set_studio_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_client boolean := coalesce(current_setting('role', true), '') in ('anon', 'authenticated');
begin
  if tg_op = 'UPDATE' then
    if is_client then
      new.slug := old.slug;
    end if;
  elsif is_client or coalesce(new.slug, '') = '' then
    new.slug := public.next_studio_slug(new.name);
  end if;
  return new;
end;
$$;

-- The backfill must not move updated_at or verified_at
alter table public.studios disable trigger user;

do $$
declare
  studio record;
begin
  for studio in select id, name from public.studios order by created_at, id loop
    update public.studios
       set slug = public.next_studio_slug(studio.name)
     where id = studio.id;
  end loop;
end;
$$;

alter table public.studios enable trigger user;

-- The default only makes the column optional in the generated Insert type; the trigger replaces it
alter table public.studios
  alter column slug set default '',
  alter column slug set not null,
  add constraint studios_slug_key unique (slug),
  add constraint studios_slug_not_empty check (slug <> '');

create trigger trg_studios_set_slug
  before insert or update on public.studios
  for each row execute function public.set_studio_slug();

grant select (slug) on public.studios to anon, authenticated;
