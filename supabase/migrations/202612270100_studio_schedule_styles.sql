-- #864: the saved look of a Studio's Schedule Images. Only new objects, so the live frontend is not affected.
-- Its own table and not columns of studios: the public can read the rows of an approved Studio.

create table if not exists public.studio_schedule_styles (
  studio_id uuid primary key references public.studios(id) on delete cascade,
  design text not null check (design in ('list', 'calendar')),
  photo_place text not null check (photo_place in ('top', 'background')),
  photo_fade smallint not null check (photo_fade between 0 and 100),
  no_photo boolean not null,
  title_size smallint not null check (title_size between 72 and 160),
  note text not null check (char_length(note) <= 50),
  title_font text not null
    check (title_font in ('classic', 'clean', 'modern', 'bold', 'round', 'elegant', 'hand', 'playful')),
  body_font text not null
    check (body_font in ('classic', 'clean', 'modern', 'bold', 'round', 'elegant', 'hand', 'playful')),
  -- All three are null for the Goooodstuff look, whose colors belong to the app
  background text check (background ~ '^#[0-9a-f]{6}$'),
  ink text check (ink ~ '^#[0-9a-f]{6}$'),
  highlight text check (highlight ~ '^#[0-9a-f]{6}$'),
  show_names boolean not null,
  show_prices boolean not null,
  show_full boolean not null,
  time_format text not null check (time_format in ('dot', 'colon', 'ampm')),
  date_style text not null check (date_style in ('plain', 'block')),
  updated_at timestamptz not null default now(),
  constraint studio_schedule_styles_colors check (num_nonnulls(background, ink, highlight) in (0, 3))
);

alter table public.studio_schedule_styles enable row level security;

drop policy if exists "Hosts read the style of their own Studio" on public.studio_schedule_styles;
create policy "Hosts read the style of their own Studio"
  on public.studio_schedule_styles for select
  to authenticated
  using (exists (
    select 1 from public.studios s
     where s.id = studio_id and s.owner_id = (select auth.uid())
  ));

drop policy if exists "Hosts add the style of their own Studio" on public.studio_schedule_styles;
create policy "Hosts add the style of their own Studio"
  on public.studio_schedule_styles for insert
  to authenticated
  with check (exists (
    select 1 from public.studios s
     where s.id = studio_id and s.owner_id = (select auth.uid())
  ));

drop policy if exists "Hosts change the style of their own Studio" on public.studio_schedule_styles;
create policy "Hosts change the style of their own Studio"
  on public.studio_schedule_styles for update
  to authenticated
  using (exists (
    select 1 from public.studios s
     where s.id = studio_id and s.owner_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.studios s
     where s.id = studio_id and s.owner_id = (select auth.uid())
  ));

revoke all on table public.studio_schedule_styles from public, anon, authenticated;
grant select, insert, update on table public.studio_schedule_styles to authenticated;
grant all on table public.studio_schedule_styles to service_role;
