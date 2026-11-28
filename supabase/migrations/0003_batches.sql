-- Batches: atomair aanmaken met onveranderlijke kopie, wegen, en een agenda-feed voor de rijping.
alter table public.batch_items add column if not exists lot_code text;
alter table public.batch_items add column if not exists position int not null default 0;
alter table public.batches add column if not exists notes text;
alter table public.batches add column if not exists maturation_days int;
create index if not exists batches_user_created on public.batches (user_id, created_at desc);
create index if not exists batch_items_batch on public.batch_items (batch_id, position);

-- Maakt een batch met een kopie van de formuleversie, geschaald naar het doelgewicht.
create function public.create_batch(p_version uuid, p_target numeric, p_number text) returns uuid language plpgsql as $$
declare v public.formula_versions; f public.formulas; total numeric; fac numeric; bid uuid; snap jsonb;
begin
  select * into v from public.formula_versions where id = p_version;
  if not found then raise exception 'version not found'; end if;
  select * into f from public.formulas where id = v.formula_id;
  select coalesce(sum(grams), 0) into total from public.formula_items where version_id = p_version;
  if total <= 0 or p_target <= 0 then raise exception 'empty formula'; end if;
  fac := p_target / total;
  select jsonb_build_object('formula_code', f.code, 'formula_name', f.name, 'version', v.version, 'ifra_category', v.ifra_category, 'notes', v.notes, 'factor', fac,
    'items', coalesce(jsonb_agg(jsonb_build_object('material_id', i.material_id, 'name', m.name, 'inci', m.inci, 'cas', m.cas, 'dilution_pct', m.dilution_pct, 'is_solvent', m.is_solvent, 'grams', i.grams, 'planned_g', round(i.grams * fac, 3)) order by i.position), '[]'::jsonb))
    into snap from public.formula_items i join public.materials m on m.id = i.material_id where i.version_id = p_version;
  insert into public.batches (number, formula_version_id, product_name, ifra_category, snapshot, target_g) values (p_number, p_version, f.name, v.ifra_category, snap, p_target) returning id into bid;
  insert into public.batch_items (batch_id, material_id, planned_g, position)
    select bid, i.material_id, round(i.grams * fac, 3), i.position from public.formula_items i where i.version_id = p_version;
  return bid;
end $$;

-- Slaat de weging op. Gewogen = alle regels hebben een gewicht. Een vergrendelde batch weigert dit.
create function public.save_batch_weights(p_batch uuid, p_items jsonb, p_notes text) returns text language plpgsql as $$
declare b public.batches; missing int; st text;
begin
  select * into b from public.batches where id = p_batch;
  if not found then raise exception 'batch not found'; end if;
  if b.locked then raise exception 'batch locked'; end if;
  update public.batch_items bi set actual_g = nullif(x->>'actual_g', '')::numeric, lot_code = nullif(x->>'lot_code', '')
    from jsonb_array_elements(p_items) x where bi.id = (x->>'id')::uuid and bi.batch_id = p_batch;
  select count(*) into missing from public.batch_items where batch_id = p_batch and actual_g is null;
  st := b.status;
  if missing = 0 and b.status = 'planned' then st := 'weighed'; elsif missing > 0 and b.status = 'weighed' then st := 'planned'; end if;
  update public.batches set notes = p_notes, status = st where id = p_batch;
  return st;
end $$;

-- Agenda-feed voor Apple Agenda of Google Agenda: alleen batches die rijpen, gekoppeld aan je privé-token.
create function public.calendar_feed(p_token uuid) returns table (number text, product_name text, maturation_until date, status text)
language sql security definer set search_path = public stable as $$
  select b.number, b.product_name, b.maturation_until, b.status from public.batches b join public.profiles p on p.id = b.user_id
  where p.calendar_token = p_token and b.maturation_until is not null and b.status in ('maturing', 'filtered') $$;
grant execute on function public.calendar_feed(uuid) to anon, authenticated;
