-- Test voor migratie 0021 op een lokale of branch-databank (nooit op productie). Draai als superuser:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/0021_formula_item_layer.test.sql
-- Alles loopt in één transactie die op het einde teruggedraaid wordt.
begin;
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000021');
select set_config('request.uid', '00000000-0000-0000-0000-000000000021', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000021', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000021","role":"authenticated"}', true);

insert into public.materials (id, user_id, name, cas, note_position) values
  ('10000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000021', 'Linalool', '78-70-6', 'top'),
  ('10000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-000000000021', 'Linalool dubbel', '78-70-6', 'top');
insert into public.formulas (id, user_id, code, name) values ('20000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000021', 'LAAG', 'Laag');
insert into public.formula_versions (id, user_id, formula_id, version) values ('30000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000021', '20000000-0000-0000-0000-000000000021', 1);

-- Met een laag, met een lege laag, en zoals een oudere app het stuurt (zonder laag).
select public.replace_formula_items('30000000-0000-0000-0000-000000000021', 'x', '4', '[
  {"material_id": "10000000-0000-0000-0000-000000000021", "grams": 1, "position": 0, "flag": "", "layer": "heart"},
  {"material_id": "10000000-0000-0000-0000-000000000021", "grams": 2, "position": 1, "flag": "weak", "layer": ""},
  {"material_id": "10000000-0000-0000-0000-000000000021", "grams": 3, "position": 2, "flag": ""}
]'::jsonb);
do $$ begin
  if (select array_agg(coalesce(layer, '-') order by position) from public.formula_items where version_id = '30000000-0000-0000-0000-000000000021') is distinct from array['heart', '-', '-'] then raise exception 'lagen niet goed bewaard'; end if;
  begin
    update public.formula_items set layer = 'midden' where version_id = '30000000-0000-0000-0000-000000000021' and position = 0;
    raise exception 'onbekende laag had moeten falen';
  exception when check_violation then null;
  end;
end $$;

-- Een nieuwe versie neemt de lagen mee.
do $$ declare nieuw uuid; begin
  nieuw := public.clone_formula_version('30000000-0000-0000-0000-000000000021');
  if (select array_agg(coalesce(layer, '-') order by position) from public.formula_items where version_id = nieuw) is distinct from array['heart', '-', '-'] then raise exception 'lagen niet meegenomen'; end if;
end $$;

-- In een vaste versie mag de laag niet meer veranderen; dubbele grondstoffen samenvoegen wel, maar niet samen met een andere laag.
insert into public.batches (id, user_id, number, formula_version_id, status) values ('40000000-0000-0000-0000-000000000021', '00000000-0000-0000-0000-000000000021', 'LAAG-1', '30000000-0000-0000-0000-000000000021', 'planned');
update public.batches set status = 'weighed' where id = '40000000-0000-0000-0000-000000000021';
do $$ begin
  begin
    update public.formula_items set layer = 'base' where version_id = '30000000-0000-0000-0000-000000000021' and position = 0;
    raise exception 'laag wijzigen had moeten falen';
  exception when sqlstate 'P0001' then if sqlerrm not like 'Deze versie is vergrendeld%' then raise; end if;
  end;
  begin
    update public.formula_items set material_id = '10000000-0000-0000-0000-000000000022', layer = 'base' where version_id = '30000000-0000-0000-0000-000000000021' and position = 0;
    raise exception 'samenvoegen met een andere laag had moeten falen';
  exception when sqlstate 'P0001' then if sqlerrm not like 'Deze versie is vergrendeld%' then raise; end if;
  end;
end $$;
update public.formula_items set material_id = '10000000-0000-0000-0000-000000000022' where version_id = '30000000-0000-0000-0000-000000000021';
do $$ begin
  if (select count(*) from public.formula_items where version_id = '30000000-0000-0000-0000-000000000021' and material_id = '10000000-0000-0000-0000-000000000022' and (layer = 'heart' or layer is null)) <> 3 then raise exception 'samenvoegen moet de laag laten staan'; end if;
end $$;
rollback;
