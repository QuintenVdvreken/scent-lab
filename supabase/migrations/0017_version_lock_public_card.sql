-- Goedgekeurde en gewogen versies vergrendeld, en de publieke geurkaart toont alleen nog het publieke deel. Veilig om meerdere keren uit te voeren.

-- 1. Vergrendeling per formuleversie. Gezet bij goedkeuren van het idee of zodra een batch van die versie gewogen is.
alter table public.formula_versions add column if not exists locked_at timestamptz;
alter table public.formula_versions add column if not exists locked_reason text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'formula_versions_locked_reason_check') then
    alter table public.formula_versions add constraint formula_versions_locked_reason_check
      check (locked_reason is null or locked_reason in ('approved', 'batch'));
  end if;
end $$;

-- Regels van een vergrendelde versie: niet toevoegen, wijzigen of verwijderen.
-- Cascades (een idee of account verwijderen) lopen in een geneste trigger en mogen wel.
create or replace function public.guard_locked_version_items() returns trigger
language plpgsql set search_path = '' as $$
declare v_id uuid; is_locked boolean;
begin
  if pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  -- Twee dubbele grondstoffen samenvoegen verandert alleen material_id: de formule blijft dezelfde.
  -- Alleen als het echt dezelfde stof is (zelfde CAS, naam of moeder/verdunning), anders zou je zo een grondstof kunnen ruilen.
  if tg_op = 'UPDATE' and new.version_id = old.version_id and new.grams = old.grams
     and new.position = old.position and new.flag is not distinct from old.flag and new.note is not distinct from old.note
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

drop trigger if exists formula_items_locked on public.formula_items;
create trigger formula_items_locked before insert or update or delete on public.formula_items
  for each row execute function public.guard_locked_version_items();

-- De versie zelf: IFRA-categorie en product liggen vast; notities blijven bewerkbaar. Een slot gaat er niet meer af.
create or replace function public.guard_locked_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 or old.locked_at is null then return new; end if;
  if new.locked_at is null then
    new.locked_at := old.locked_at;
    new.locked_reason := old.locked_reason;
  end if;
  if new.ifra_category is distinct from old.ifra_category
     or new.product_kind is distinct from old.product_kind
     or new.target_concentrate_pct is distinct from old.target_concentrate_pct
     or new.solvent is distinct from old.solvent
     or new.formula_id is distinct from old.formula_id
     or new.version is distinct from old.version then
    raise exception 'Deze versie is vergrendeld. Maak een nieuwe versie om te wijzigen.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists formula_versions_locked on public.formula_versions;
create trigger formula_versions_locked before update on public.formula_versions
  for each row execute function public.guard_locked_version();

-- Een vergrendelde versie los verwijderen kan niet; een heel idee of account verwijderen (cascade) wel.
create or replace function public.guard_locked_version_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 or old.locked_at is null then return old; end if;
  raise exception 'Deze versie is vergrendeld en kan niet verwijderd worden.' using errcode = 'P0001';
end $$;

drop trigger if exists formula_versions_locked_delete on public.formula_versions;
create trigger formula_versions_locked_delete before delete on public.formula_versions
  for each row execute function public.guard_locked_version_delete();

-- Goedkeuren vergrendelt de gemaakte versie van het idee.
create or replace function public.lock_on_approve() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    -- De versie die echt gemaakt is (laatste batch), anders de laatste versie.
    update public.formula_versions v set locked_at = now(), locked_reason = 'approved'
    where v.id = coalesce(
        (select b.formula_version_id from public.batches b join public.formula_versions x on x.id = b.formula_version_id
          where x.formula_id = new.id order by b.created_at desc limit 1),
        (select id from public.formula_versions where formula_id = new.id order by version desc limit 1))
      and v.locked_at is null;
  end if;
  return new;
end $$;

drop trigger if exists formulas_lock_on_approve on public.formulas;
create trigger formulas_lock_on_approve after update of status on public.formulas
  for each row execute function public.lock_on_approve();

-- Een batch die gewogen is (of verder): de versie waaruit hij komt, ligt vast.
create or replace function public.lock_on_weighed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.formula_version_id is not null and new.status in ('weighed', 'bottled', 'filtered', 'maturing', 'released') then
    update public.formula_versions v set locked_at = now(), locked_reason = 'batch'
    where v.id = new.formula_version_id and v.locked_at is null;
  end if;
  return new;
end $$;

drop trigger if exists batches_lock_version on public.batches;
create trigger batches_lock_version after insert or update of status on public.batches
  for each row execute function public.lock_on_weighed();

-- Bestaande gegevens: goedgekeurde ideeën en versies met een gewogen batch meteen vergrendelen.
-- Zonder "laatst bewerkt" van al die ideeën te verschuiven (formula_versions_touch even uit).
alter table public.formula_versions disable trigger user;
update public.formula_versions v set locked_at = now(), locked_reason = 'batch'
where v.locked_at is null and exists (
  select 1 from public.batches b
  where b.formula_version_id = v.id and b.status in ('weighed', 'bottled', 'filtered', 'maturing', 'released')
);
update public.formula_versions v set locked_at = now(), locked_reason = 'approved'
where v.locked_at is null
  and v.id = (select id from public.formula_versions x where x.formula_id = v.formula_id order by version desc limit 1)
  and exists (select 1 from public.formulas f where f.id = v.formula_id and f.status = 'approved');
alter table public.formula_versions enable trigger user;

-- Een nieuwe versie begint altijd open, ook als ze van een vergrendelde komt.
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

revoke execute on function public.guard_locked_version_items() from public, anon, authenticated;
revoke execute on function public.guard_locked_version() from public, anon, authenticated;
revoke execute on function public.lock_on_approve() from public, anon, authenticated;
revoke execute on function public.lock_on_weighed() from public, anon, authenticated;
revoke execute on function public.guard_locked_version_delete() from public, anon, authenticated;

-- 2. Publieke geurkaart: alleen het publieke deel van de snapshot (ingrediënten, allergenen, klasse, piramide,
--    projectie, houdbaarheid, versie, inspiratie, datum). Nooit grammen, nooit label.review (privé notities
--    per grondstof), nooit label.workflow. Oudere batches zonder snapshot.public krijgen een vaste witte lijst
--    uit label, zodat oude QR-codes blijven werken.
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
    'ifra_category', b.ifra_category,
    'version', b.snapshot -> 'version',
    'public', coalesce(
      (b.snapshot -> 'public') - 'inspiration',
      case when b.label is null then null else jsonb_strip_nulls(jsonb_build_object(
        'ingredients', b.label -> 'ingredients',
        'allergens', b.label -> 'allergens',
        'concentrate_pct', b.label -> 'concentrate_pct',
        'pyramid', b.label -> 'pyramid',
        'projection', b.label -> 'projection',
        'longevity_hours', b.label -> 'longevity_hours',
        'version', b.label -> 'version',
        'created_on', b.label -> 'created_on',
        'legacy', true
      )) end
    ),
    'story', coalesce(c.story, ''),
    'maker', c.maker,
    'feedback_open', coalesce(c.feedback_open, true)
  )
  from public.batches b
  left join public.batch_cards c on c.batch_id = b.id and c.user_id = b.user_id
  where b.public_token = p_token and b.status in ('bottled', 'maturing', 'released')
$$;
revoke all on function public.public_card(uuid) from public;
grant execute on function public.public_card(uuid) to anon, authenticated;
