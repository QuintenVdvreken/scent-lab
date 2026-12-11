-- Gereedschap voor de maker: etiketten in je account, grondstofindrukken per verdunning, neustraining,
-- blindtests, geurdagboek, geurkaart met feedback en een privé mediabucket voor foto's.

-- Etiketstudio: je standaardontwerp, logo en printvoorkeur; en het ontwerp per batch.
create table if not exists public.label_studio (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  template jsonb,
  logo text check (logo is null or (logo like 'data:image/%' and length(logo) < 1600000)),
  print_mode text check (print_mode in ('sheet', 'roll')),
  updated_at timestamptz not null default now()
);
create table if not exists public.batch_label_designs (
  batch_id uuid primary key references public.batches(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  design jsonb not null,
  updated_at timestamptz not null default now()
);

-- Hoe ruikt een grondstof op 1 % of 10 %, na 10 minuten of na een dag? Je eigen naslagwerk.
create table if not exists public.material_impressions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  dilution_pct numeric not null check (dilution_pct > 0 and dilution_pct <= 100),
  minutes integer not null default 0 check (minutes >= 0 and minutes <= 100000),
  intensity smallint check (intensity between 1 and 5),
  words text not null default '' check (length(words) <= 600),
  created_at timestamptz not null default now()
);
create index if not exists material_impressions_material_idx on public.material_impressions (material_id);

-- Neustraining: een blinde code per flesje en je antwoorden.
alter table public.materials add column if not exists blind_code text check (blind_code is null or blind_code ~ '^[A-Z0-9]{2,4}$');
create unique index if not exists materials_blind_code_uq on public.materials (user_id, blind_code) where blind_code is not null;
create table if not exists public.nose_training (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  mode text not null check (mode in ('family', 'name', 'free')),
  answer text not null default '' check (length(answer) <= 200),
  correct boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists nose_training_user_idx on public.nose_training (user_id, created_at desc);

-- Blindtest: twee of meer stalen onder een willekeurige code, pas na je oordeel onthuld.
create table if not exists public.blind_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '' check (length(title) <= 120),
  items jsonb not null default '[]'::jsonb,
  ratings jsonb not null default '{}'::jsonb,
  winner text check (winner is null or length(winner) <= 8),
  revealed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Geurdagboek: geuren uit het echte leven, met foto en plek.
create table if not exists public.scent_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 140),
  body text not null default '' check (length(body) <= 4000),
  place text check (place is null or length(place) <= 120),
  moods text[] not null default '{}',
  smelled_on date not null default current_date,
  photo_path text check (photo_path is null or length(photo_path) <= 300),
  formula_id uuid references public.formulas(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists scent_journal_user_idx on public.scent_journal (user_id, smelled_on desc);

-- Geurkaart: je verhaal bij een batch, en feedback van wie een staaltje kreeg.
create table if not exists public.batch_cards (
  batch_id uuid primary key references public.batches(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  story text not null default '' check (length(story) <= 1200),
  maker text check (maker is null or length(maker) <= 80),
  feedback_open boolean not null default true,
  updated_at timestamptz not null default now()
);
create table if not exists public.batch_feedback (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text check (name is null or length(name) <= 60),
  rating smallint not null check (rating between 1 and 5),
  words text not null default '' check (length(words) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists batch_feedback_batch_idx on public.batch_feedback (batch_id, created_at desc);

-- Rijen zijn van wie ze maakte.
do $$
declare t text;
begin
  foreach t in array array['label_studio', 'batch_label_designs', 'material_impressions', 'nose_training', 'blind_tests', 'scent_journal', 'batch_cards'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Feedback lees en wis je zelf; toevoegen gaat alleen via de geurkaart.
alter table public.batch_feedback enable row level security;
drop policy if exists "own feedback read" on public.batch_feedback;
create policy "own feedback read" on public.batch_feedback for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "own feedback delete" on public.batch_feedback;
create policy "own feedback delete" on public.batch_feedback for delete to authenticated using (user_id = (select auth.uid()));

-- De publieke geurkaart: enkel wat op het etiket staat, plus je verhaal.
create or replace function public.public_card(p_token uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'number', b.number,
    'product_name', b.product_name,
    'volume_ml', b.bottle_ml,
    'released_at', b.released_at,
    'created_at', b.created_at,
    'status', b.status,
    'label', b.label,
    'story', coalesce(c.story, ''),
    'maker', c.maker,
    'feedback_open', coalesce(c.feedback_open, true)
  )
  from public.batches b
  left join public.batch_cards c on c.batch_id = b.id
  where b.public_token = p_token and b.status in ('bottled', 'maturing', 'released')
$$;

create or replace function public.submit_batch_feedback(p_token uuid, p_name text, p_rating integer, p_words text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare b record;
begin
  if p_rating is null or p_rating < 1 or p_rating > 5 then return false; end if;
  select bt.id, bt.user_id into b
  from public.batches bt
  left join public.batch_cards c on c.batch_id = bt.id
  where bt.public_token = p_token and bt.status in ('bottled', 'maturing', 'released') and coalesce(c.feedback_open, true);
  if b.id is null then return false; end if;
  -- Rem op misbruik: hoogstens 30 reacties per batch per uur.
  if (select count(*) from public.batch_feedback f where f.batch_id = b.id and f.created_at > now() - interval '1 hour') >= 30 then
    return false;
  end if;
  insert into public.batch_feedback (batch_id, user_id, name, rating, words)
  values (b.id, b.user_id, nullif(left(btrim(coalesce(p_name, '')), 60), ''), p_rating, left(btrim(coalesce(p_words, '')), 1000));
  return true;
end $$;

revoke all on function public.public_card(uuid) from public;
revoke all on function public.submit_batch_feedback(uuid, text, integer, text) from public;
grant execute on function public.public_card(uuid) to anon, authenticated;
grant execute on function public.submit_batch_feedback(uuid, text, integer, text) to anon, authenticated;

-- Privé mediabucket: elke gebruiker in een eigen map (<user id>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "media own read" on storage.objects;
create policy "media own read" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "media own insert" on storage.objects;
create policy "media own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "media own update" on storage.objects;
create policy "media own update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "media own delete" on storage.objects;
create policy "media own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
