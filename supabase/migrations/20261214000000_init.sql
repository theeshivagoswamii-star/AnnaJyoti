-- AnnaJyoti: NGO directory schema (phase 1)
-- Applied by the Supabase GitHub integration, or paste into SQL Editor and Run.
--
-- Design rules:
--   * Visitors (anon) can read ONLY verified NGOs, and only public columns.
--   * Private NGO details (registration no., email, phone) live in a separate
--     table with RLS on and NO policies, so the public API can never read them.
--   * Nobody can write through the public API. Add and verify NGOs from the
--     Supabase dashboard (Table Editor) or later through the admin panel.

create table if not exists public.ngos (
  id              uuid primary key default gen_random_uuid(),
  slug            text not null unique check (slug ~ '^[a-z0-9-]{1,80}$'),
  name            text not null check (char_length(name) between 2 and 120),
  city            text,
  state           text,
  about           text check (char_length(about) <= 1000),
  categories      text[] not null default '{}',   -- e.g. {Food,Clothes,Books}
  accepts         text[] not null default '{}',   -- e.g. {"Cooked Food","Dry Ration"}
  operating_hours text,
  website         text,
  instagram       text,
  facebook        text,
  logo_url        text,
  lat             double precision check (lat between -90 and 90),
  lng             double precision check (lng between -180 and 180),
  status          text not null default 'pending'
                  check (status in ('pending', 'verified', 'suspended')),
  verified_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists ngos_status_name_idx on public.ngos (status, name);
create index if not exists ngos_city_idx        on public.ngos (city);
create index if not exists ngos_categories_idx  on public.ngos using gin (categories);

-- Private details: never exposed to the public API.
create table if not exists public.ngo_private (
  ngo_id          uuid primary key references public.ngos (id) on delete cascade,
  registration_no text,
  contact_name    text,
  contact_email   text,
  contact_phone   text,
  notes           text,
  created_at      timestamptz not null default now()
);

-- Keep updated_at fresh.
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists ngos_set_updated_at on public.ngos;
create trigger ngos_set_updated_at
  before update on public.ngos
  for each row execute function public.set_updated_at();

-- Row Level Security
alter table public.ngos        enable row level security;
alter table public.ngo_private enable row level security;

drop policy if exists "Public can read verified NGOs" on public.ngos;
create policy "Public can read verified NGOs"
  on public.ngos for select
  to anon, authenticated
  using (status = 'verified');

-- ngo_private: intentionally NO policies. Only the service role (dashboard,
-- server code) can touch it.

-- Public API is read-only, even if a policy is added by mistake later.
revoke insert, update, delete, truncate on public.ngos        from anon, authenticated;
revoke all                                on public.ngo_private from anon, authenticated;

-- To try the site, add ONE real NGO from the Table Editor (or uncomment below
-- and edit every value). Do not publish made-up NGOs as "verified".
--
-- insert into public.ngos (slug, name, city, state, about, categories, accepts, status, verified_at)
-- values ('example-ngo', 'Example NGO', 'Gorakhpur', 'Uttar Pradesh',
--         'Short description of the real work this NGO does.',
--         '{Food}', '{"Cooked Food"}', 'verified', now());

-- Volunteer interest form (Seva Mandal). Visitors can only INSERT; nobody can
-- read, change or delete rows through the public API. Read them in the dashboard.
create table if not exists public.volunteer_applications (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null check (char_length(full_name) between 2 and 80),
  phone      text not null check (phone ~ '^[6-9][0-9]{9}$'),
  city       text not null check (char_length(city) between 2 and 80),
  interest   text check (char_length(interest) <= 60),
  is_adult   boolean not null check (is_adult),
  consent    boolean not null check (consent),
  created_at timestamptz not null default now()
);

alter table public.volunteer_applications enable row level security;

revoke all on public.volunteer_applications from anon, authenticated;
grant insert (full_name, phone, city, interest, is_adult, consent)
  on public.volunteer_applications to anon, authenticated;

drop policy if exists "Public can apply" on public.volunteer_applications;
create policy "Public can apply"
  on public.volunteer_applications for insert
  to anon, authenticated
  with check (is_adult and consent);
