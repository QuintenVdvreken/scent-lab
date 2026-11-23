-- Geurlab Pro, schema v1. Plak in Supabase > SQL Editor en voer uit.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  locale text not null default 'nl' check (locale in ('nl','en')),
  theme text not null default 'system' check (theme in ('system','light','dark')),
  weigh_mode text not null default 'g3' check (weigh_mode in ('g3','g2','drops')),
  currency text not null default 'EUR',
  ifra_category text not null default '4',
  solvent text not null default 'ethanol',
  drops_per_ml numeric not null default 20,
  ml_per_spray numeric not null default 0.1,
  batch_format text not null default 'GL-{YY}{MM}{DD}-{CODE}-{NN}',
  calendar_token uuid not null default gen_random_uuid(),
  layout jsonb not null default '{}',
  ai_enabled boolean not null default true,
  ai_voice boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select to authenticated using (id = auth.uid());
create policy "own profile update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.profiles (id) values (new.id) on conflict do nothing; return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Collectie en mixlab
create table public.perfumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, house text not null default '', color text not null default '#62E0F0',
  is_tester boolean not null default false,
  profile smallint[] not null default '{2,2,2,2,2,2}',            -- fris, fruitig, zoet, houtig, kruidig, muskus (0-5)
  projection smallint not null default 3 check (projection between 1 and 5),
  longevity smallint not null default 3 check (longevity between 1 and 5),
  pyramid jsonb, pyramid_src text, note_check boolean not null default false,
  created_at timestamptz not null default now());
create table public.mixes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, items jsonb not null default '[]',             -- [{perfume_id, sprays}]
  dominant text, created_at timestamptz not null default now());
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')), content text not null,
  actions jsonb, before_snapshot jsonb, created_at timestamptz not null default now());

-- Grondstoffen en voorraad
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, url text, notes text);
create table public.materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, inci text, cas text, ec text,
  supplier_id uuid references public.suppliers(id) on delete set null,
  parent_id uuid references public.materials(id) on delete cascade,  -- verdunning van een moedermateriaal
  dilution_pct numeric not null default 100 check (dilution_pct > 0 and dilution_pct <= 100),
  solvent text, is_solvent boolean not null default false,
  price numeric, pack_g numeric, density numeric,
  odor_desc text, family text,
  note_position text check (note_position in ('top','heart','base')),
  tenacity_hours numeric, strength smallint check (strength between 1 and 4),
  ifra jsonb,           -- {"4": 0.5, "1": 0.1, ...} maximaal % in het eindproduct per categorie, null = onbekend
  allergens jsonb,      -- [{"cas":"...","name":"...","pct":1.2}] gehalte in het materiaal, null = onbekend
  sds_url text, notes text, created_at timestamptz not null default now());
create table public.material_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  lot_code text, qty_g numeric not null default 0, price_per_g numeric,
  received_on date, opened_on date, expires_on date,
  supplier_id uuid references public.suppliers(id) on delete set null);

-- Formules
create table public.formulas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code text not null, name text not null,
  status text not null default 'draft' check (status in ('draft','testing','approved','archived')),
  created_at timestamptz not null default now(), unique (user_id, code));
create table public.formula_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  formula_id uuid not null references public.formulas(id) on delete cascade,
  version int not null, notes text, target_concentrate_pct numeric,
  ifra_category text not null default '4', solvent text,
  created_at timestamptz not null default now(), unique (formula_id, version));
create table public.formula_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version_id uuid not null references public.formula_versions(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  grams numeric(12,3) not null check (grams >= 0), position int not null default 0,
  flag text check (flag in ('strong','weak')), note text);

-- Batches
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  number text not null,
  formula_version_id uuid references public.formula_versions(id) on delete set null,
  product_name text, ifra_category text not null default '4',
  snapshot jsonb not null default '{}',     -- onveranderlijke kopie van de formuleversie
  target_g numeric,
  status text not null default 'planned' check (status in ('planned','weighed','maturing','filtered','bottled','released','rejected')),
  locked boolean not null default false,
  bottles int, bottle_ml numeric, maturation_until date,
  public_token uuid not null default gen_random_uuid() unique,
  label jsonb,                              -- gegevens voor het etiket (ingredienten, allergenen)
  created_at timestamptz not null default now(), released_at timestamptz,
  unique (user_id, number));
create table public.batch_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  batch_id uuid not null references public.batches(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete restrict,
  lot_id uuid references public.material_lots(id) on delete set null,
  planned_g numeric(12,3) not null, actual_g numeric(12,3));
create table public.evaluations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  formula_version_id uuid references public.formula_versions(id) on delete set null,
  batch_id uuid references public.batches(id) on delete set null,
  perfume_id uuid references public.perfumes(id) on delete set null,
  timepoint_min int not null default 0, intensity smallint check (intensity between 0 and 5),
  notes text, photo_path text, created_at timestamptz not null default now());

-- Elke rij is van de eigenaar. Niemand ziet andermans data.
do $$ declare t text; begin
  foreach t in array array['perfumes','mixes','chat_messages','suppliers','materials','material_lots','formulas','formula_versions','formula_items','batches','batch_items','evaluations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Een vergrendelde batch kan niet meer gewijzigd worden.
create function public.guard_locked_batch() returns trigger language plpgsql as $$
begin if old.locked then raise exception 'Batch % is vergrendeld', old.number; end if; return new; end $$;
create trigger batches_locked before update on public.batches for each row execute function public.guard_locked_batch();

-- Referentiedata (alleen lezen voor ingelogde gebruikers; laden met de service-sleutel of in de SQL editor)
create table public.ifra_standards (
  id uuid primary key default gen_random_uuid(), amendment text not null, cas text, name text not null,
  limits jsonb not null, unique (amendment, cas, name));
create table public.eu_allergens (
  id uuid primary key default gen_random_uuid(), inci text not null, cas text,
  threshold_leave_on numeric not null default 0.001, threshold_rinse_off numeric not null default 0.01, unique (inci, cas));
alter table public.ifra_standards enable row level security;
alter table public.eu_allergens enable row level security;
create policy "read" on public.ifra_standards for select to authenticated using (true);
create policy "read" on public.eu_allergens for select to authenticated using (true);

-- Publieke batchpagina (QR op het etiket): alleen veilige velden, nooit de formule.
create function public.public_batch(p_token uuid)
returns table (number text, product_name text, volume_ml numeric, bottles int, released_at timestamptz, ifra_category text, label jsonb)
language sql security definer set search_path = public stable as $$
  select b.number, b.product_name, b.bottle_ml, b.bottles, b.released_at, b.ifra_category, b.label
  from public.batches b where b.public_token = p_token and b.status = 'released' $$;
grant execute on function public.public_batch(uuid) to anon, authenticated;

-- Houdt een gratis Supabase-project wakker (zie /api/keepalive)
create function public.ping() returns timestamptz language sql security definer set search_path = public as $$ select now() $$;
grant execute on function public.ping() to anon, authenticated;
