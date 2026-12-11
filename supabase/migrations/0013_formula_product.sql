-- Een formule is het concentraat. Wat het wordt (spray, olie of iets voor in huis), hoeveel concentraat
-- erin gaat en welke drager de rest vult, staat per versie: target_concentrate_pct en solvent (id van de drager).
alter table public.formula_versions add column if not exists product_kind text
  check (product_kind is null or product_kind in ('spray', 'oil', 'home'));

-- Een nieuwe versie neemt die keuze mee.
create or replace function public.clone_formula_version(p_from uuid)
returns uuid language plpgsql set search_path = '' as $$
declare v public.formula_versions; nid uuid;
begin
  select * into v from public.formula_versions where id = p_from;
  if not found then raise exception 'version not found'; end if;
  insert into public.formula_versions (formula_id, version, notes, target_concentrate_pct, ifra_category, solvent, product_kind)
    select v.formula_id, coalesce(max(version), 0) + 1, v.notes, v.target_concentrate_pct, v.ifra_category, v.solvent, v.product_kind
    from public.formula_versions where formula_id = v.formula_id returning id into nid;
  insert into public.formula_items (version_id, material_id, grams, position, flag, note)
    select nid, material_id, grams, position, flag, note from public.formula_items where version_id = p_from;
  return nid;
end $$;

-- Ongewijzigd, alleen met een vaste search_path.
alter function public.replace_formula_items(uuid, text, text, jsonb) set search_path = '';
