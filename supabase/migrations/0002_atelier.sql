-- Atelier: leverancier als tekst, eigen allergenenlijst per gebruiker, en atomaire opslag van formules.
alter table public.materials add column if not exists supplier_name text;
alter table public.materials add column if not exists ifra_amendment text;
create index if not exists materials_user_name on public.materials (user_id, name);
create index if not exists formula_items_version on public.formula_items (version_id);

create table public.allergen_refs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  inci text not null, cas text not null,
  threshold_leave_on numeric not null default 0.001, threshold_rinse_off numeric not null default 0.01,
  unique (user_id, cas));
alter table public.allergen_refs enable row level security;
create policy "own rows" on public.allergen_refs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Vervangt de regels van een formuleversie in een keer: of alles lukt, of niets verandert.
create function public.replace_formula_items(p_version uuid, p_notes text, p_ifra text, p_items jsonb) returns void language plpgsql as $$
begin
  if not exists (select 1 from public.formula_versions where id = p_version) then raise exception 'version not found'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i where not exists (select 1 from public.materials m where m.id = (i->>'material_id')::uuid)) then raise exception 'material not found'; end if;
  update public.formula_versions set notes = p_notes, ifra_category = p_ifra where id = p_version;
  delete from public.formula_items where version_id = p_version;
  insert into public.formula_items (version_id, material_id, grams, position, flag)
    select p_version, (i->>'material_id')::uuid, (i->>'grams')::numeric, (i->>'position')::int, nullif(i->>'flag', '') from jsonb_array_elements(p_items) i;
end $$;

-- Maakt een nieuwe versie als kopie van een bestaande.
create function public.clone_formula_version(p_from uuid) returns uuid language plpgsql as $$
declare v public.formula_versions; nid uuid;
begin
  select * into v from public.formula_versions where id = p_from;
  if not found then raise exception 'version not found'; end if;
  insert into public.formula_versions (formula_id, version, notes, target_concentrate_pct, ifra_category, solvent)
    select v.formula_id, coalesce(max(version), 0) + 1, v.notes, v.target_concentrate_pct, v.ifra_category, v.solvent
    from public.formula_versions where formula_id = v.formula_id returning id into nid;
  insert into public.formula_items (version_id, material_id, grams, position, flag, note)
    select nid, material_id, grams, position, flag, note from public.formula_items where version_id = p_from;
  return nid;
end $$;
