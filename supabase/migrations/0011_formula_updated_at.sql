-- Laatst bewerkt per idee: de formule zelf, haar versies en haar regels houden dit bij.
alter table public.formulas add column if not exists updated_at timestamptz not null default now();

update public.formulas f set updated_at = greatest(
  f.created_at,
  coalesce((select max(v.created_at) from public.formula_versions v where v.formula_id = f.id), f.created_at),
  coalesce((select max(b.created_at) from public.batches b join public.formula_versions v on v.id = b.formula_version_id where v.formula_id = f.id), f.created_at)
);

create or replace function public.touch_formula() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.touch_formula_parent() returns trigger
language plpgsql set search_path = '' as $$
declare fid uuid;
begin
  if tg_table_name = 'formula_versions' then
    fid := coalesce(new.formula_id, old.formula_id);
  else
    select v.formula_id into fid from public.formula_versions v where v.id = coalesce(new.version_id, old.version_id);
  end if;
  if fid is not null then
    update public.formulas set updated_at = now() where id = fid and updated_at < now();
  end if;
  return null;
end $$;

drop trigger if exists formulas_touch on public.formulas;
create trigger formulas_touch before update on public.formulas
  for each row when (old.* is distinct from new.*) execute function public.touch_formula();

drop trigger if exists formula_versions_touch on public.formula_versions;
create trigger formula_versions_touch after insert or update on public.formula_versions
  for each row execute function public.touch_formula_parent();

drop trigger if exists formula_items_touch on public.formula_items;
create trigger formula_items_touch after insert or update or delete on public.formula_items
  for each row execute function public.touch_formula_parent();
