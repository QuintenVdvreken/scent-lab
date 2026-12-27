-- Per regel van een versie: in welke laag je een geur zet. Leeg = de laag van de grondstof zelf.
-- De kolom is leeg voor alle bestaande regels, dus geen enkele formule verandert. Veilig om meerdere keren uit te voeren.
alter table public.formula_items add column if not exists layer text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'formula_items_layer_check') then
    alter table public.formula_items add constraint formula_items_layer_check
      check (layer is null or layer in ('top', 'heart', 'base'));
  end if;
end $$;

-- Als voorheen, met de laag erbij. Een oudere app stuurt geen laag mee: dan blijft hij leeg.
create or replace function public.replace_formula_items(p_version uuid, p_notes text, p_ifra text, p_items jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.formula_versions where id = p_version) then raise exception 'version not found'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) i where not exists (select 1 from public.materials m where m.id = (i->>'material_id')::uuid)) then raise exception 'material not found'; end if;
  update public.formula_versions set notes = p_notes, ifra_category = p_ifra where id = p_version;
  delete from public.formula_items where version_id = p_version;
  insert into public.formula_items (version_id, material_id, grams, position, flag, layer)
    select p_version, (i->>'material_id')::uuid, (i->>'grams')::numeric, (i->>'position')::int, nullif(i->>'flag', ''), nullif(i->>'layer', '') from jsonb_array_elements(p_items) i;
end $$;

-- Een nieuwe versie neemt de lagen mee.
create or replace function public.clone_formula_version(p_from uuid)
returns uuid language plpgsql set search_path = '' as $$
declare v public.formula_versions; nid uuid;
begin
  select * into v from public.formula_versions where id = p_from;
  if not found then raise exception 'version not found'; end if;
  insert into public.formula_versions (formula_id, version, notes, target_concentrate_pct, ifra_category, solvent, product_kind)
    select v.formula_id, coalesce(max(version), 0) + 1, v.notes, v.target_concentrate_pct, v.ifra_category, v.solvent, v.product_kind
    from public.formula_versions where formula_id = v.formula_id returning id into nid;
  insert into public.formula_items (version_id, material_id, grams, position, flag, note, layer)
    select nid, material_id, grams, position, flag, note, layer from public.formula_items where version_id = p_from;
  return nid;
end $$;

-- Samenvoegen van dubbele grondstoffen mag in een vergrendelde versie nog altijd, maar de laag veranderen niet.
create or replace function public.guard_locked_version_items() returns trigger
language plpgsql set search_path = '' as $$
declare v_id uuid; is_locked boolean;
begin
  if pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  -- Twee dubbele grondstoffen samenvoegen verandert alleen material_id: de formule blijft dezelfde.
  -- Alleen als het echt dezelfde stof is (zelfde CAS, naam of moeder/verdunning), anders zou je zo een grondstof kunnen ruilen.
  if tg_op = 'UPDATE' and new.version_id = old.version_id and new.grams = old.grams
     and new.position = old.position and new.flag is not distinct from old.flag and new.note is not distinct from old.note
     and new.layer is not distinct from old.layer
     and exists (
       select 1 from public.materials a, public.materials b
       where a.id = old.material_id and b.id = new.material_id
         and ((a.cas is not null and a.cas <> '' and a.cas = b.cas) or regexp_replace(lower(a.name), '[^a-z0-9]+', '', 'g') = regexp_replace(lower(b.name), '[^a-z0-9]+', '', 'g')
              or a.parent_id = b.id or b.parent_id = a.id or (a.parent_id is not null and a.parent_id = b.parent_id))
     ) then
    return new;
  end if;
  v_id := case when tg_op = 'DELETE' then old.version_id else new.version_id end;
  select v.locked_at is not null into is_locked from public.formula_versions v where v.id = v_id;
  if not coalesce(is_locked, false) and tg_op = 'UPDATE' and old.version_id <> new.version_id then
    select v.locked_at is not null into is_locked from public.formula_versions v where v.id = old.version_id;
  end if;
  if coalesce(is_locked, false) then
    raise exception 'Deze versie is vergrendeld. Maak een nieuwe versie om te wijzigen.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

revoke execute on function public.guard_locked_version_items() from public, anon, authenticated;
