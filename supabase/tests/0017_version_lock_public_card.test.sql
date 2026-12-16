-- Test voor migratie 0017 op een lokale of branch-databank (nooit op productie). Draai als superuser:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/0017_version_lock_public_card.test.sql
-- Alles loopt in één transactie die op het einde teruggedraaid wordt.
begin;
insert into auth.users (id) values ('00000000-0000-0000-0000-000000000001');
select set_config('request.uid', '00000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

insert into public.materials (id, user_id, name, cas) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Linalool', '78-70-6'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'Linalool dubbel', '78-70-6'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Coumarin', '91-64-5');
insert into public.formulas (id, user_id, code, name) values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'SEASA', 'Seaside');
insert into public.formula_versions (id, user_id, formula_id, version) values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 1);
insert into public.formula_items (user_id, version_id, material_id, grams) values ('00000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 2);

-- Een geplande batch vergrendelt nog niets; gewogen wel.
insert into public.batches (id, user_id, number, formula_version_id, snapshot, label) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'SEASA-1', '30000000-0000-0000-0000-000000000001',
   '{"public": {"ingredients": ["PARFUM"], "allergens": [], "inspiration": "[Review] privé"}, "items": [{"grams": 2, "planned_g": 2}]}',
   '{"review": {"summary": "privé"}, "workflow": {"stages": []}, "ingredients": ["OUD"], "inspiration": "[Drydown] privé"}');
do $$ begin
  if (select locked_at from public.formula_versions where id = '30000000-0000-0000-0000-000000000001') is not null then raise exception 'planned mag niet vergrendelen'; end if;
end $$;
update public.batches set status = 'weighed' where id = '40000000-0000-0000-0000-000000000001';
do $$ begin
  if (select locked_reason from public.formula_versions where id = '30000000-0000-0000-0000-000000000001') is distinct from 'batch' then raise exception 'gewogen moet vergrendelen'; end if;
end $$;

-- Regels en product van een vergrendelde versie: geweigerd. Notities: toegestaan. Slot eraf: genegeerd.
do $$ begin
  begin
    update public.formula_items set grams = 3 where version_id = '30000000-0000-0000-0000-000000000001';
    raise exception 'regel wijzigen had moeten falen';
  exception when sqlstate 'P0001' then if sqlerrm not like 'Deze versie is vergrendeld%' then raise; end if;
  end;
  begin
    insert into public.formula_items (user_id, version_id, material_id, grams) values ('00000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1);
    raise exception 'regel toevoegen had moeten falen';
  exception when sqlstate 'P0001' then if sqlerrm not like 'Deze versie is vergrendeld%' then raise; end if;
  end;
  begin
    perform public.replace_formula_items('30000000-0000-0000-0000-000000000001', 'x', '4', '[]'::jsonb);
    raise exception 'replace_formula_items had moeten falen';
  exception when sqlstate 'P0001' then if sqlerrm not like 'Deze versie is vergrendeld%' then raise; end if;
  end;
  begin
    update public.formula_versions set ifra_category = '5A' where id = '30000000-0000-0000-0000-000000000001';
    raise exception 'categorie wijzigen had moeten falen';
  exception when sqlstate 'P0001' then if sqlerrm not like 'Deze versie is vergrendeld%' then raise; end if;
  end;
end $$;
update public.formula_versions set notes = 'nog bewerkbaar', locked_at = null where id = '30000000-0000-0000-0000-000000000001';
do $$ begin
  if (select locked_at from public.formula_versions where id = '30000000-0000-0000-0000-000000000001') is null then raise exception 'slot mag er niet af'; end if;
end $$;
-- Dubbele grondstof samenvoegen (alleen material_id) mag wel.
update public.formula_items set material_id = '10000000-0000-0000-0000-000000000002' where version_id = '30000000-0000-0000-0000-000000000001';
-- Een andere stof erin ruilen mag niet.
do $$ begin
  begin
    update public.formula_items set material_id = '10000000-0000-0000-0000-000000000003' where version_id = '30000000-0000-0000-0000-000000000001';
    raise exception 'ruil had geweigerd moeten worden';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'ruil%' then raise; end if;
  end;
end $$;
-- Een vergrendelde versie los verwijderen mag niet.
do $$ begin
  begin
    delete from public.formula_versions where id = '30000000-0000-0000-0000-000000000001';
    raise exception 'verwijderen had geweigerd moeten worden';
  exception when sqlstate 'P0001' then
    if sqlerrm like 'verwijderen had%' then raise; end if;
  end;
end $$;

-- Een nieuwe versie is open; goedkeuren vergrendelt de gemaakte versie (v1, met batch), niet de ongeteste v2.
select public.clone_formula_version('30000000-0000-0000-0000-000000000001');
do $$ begin
  if (select locked_at from public.formula_versions where formula_id = '20000000-0000-0000-0000-000000000001' and version = 2) is not null then raise exception 'nieuwe versie moet open zijn'; end if;
end $$;
update public.formulas set status = 'approved' where id = '20000000-0000-0000-0000-000000000001';
do $$ begin
  if (select locked_at from public.formula_versions where formula_id = '20000000-0000-0000-0000-000000000001' and version = 2) is not null then raise exception 'ongeteste v2 mag niet vergrendelen'; end if;
  if (select locked_at from public.formula_versions where formula_id = '20000000-0000-0000-0000-000000000001' and version = 1) is null then raise exception 'v1 moet vergrendeld zijn'; end if;
end $$;

-- Publieke kaart als anon: alleen het publieke deel, geen review, workflow of grammen.
update public.batches set status = 'bottled' where id = '40000000-0000-0000-0000-000000000001';
do $$ declare tok uuid; card jsonb; begin
  select public_token into tok from public.batches where id = '40000000-0000-0000-0000-000000000001';
  execute 'set local role anon';
  card := public.public_card(tok);
  execute 'reset role';
  if card::text like '%privé%' or card::text like '%workflow%' or card::text like '%planned_g%' or card ? 'label' then raise exception 'kaart lekt: %', card; end if;
  if card -> 'public' -> 'ingredients' ->> 0 <> 'PARFUM' then raise exception 'publiek deel ontbreekt: %', card; end if;
end $$;
-- Oudere batch zonder snapshot.public: witte lijst uit label, nog steeds zonder review.
update public.batches set snapshot = '{}'::jsonb where id = '40000000-0000-0000-0000-000000000001';
do $$ declare card jsonb; begin
  select public.public_card(public_token) into card from public.batches where id = '40000000-0000-0000-0000-000000000001';
  if card::text like '%privé%' or card::text like '%workflow%' then raise exception 'legacy lekt: %', card; end if;
  if card -> 'public' -> 'ingredients' ->> 0 <> 'OUD' then raise exception 'legacy ingrediënten ontbreken: %', card; end if;
end $$;

-- Een idee met vergrendelde versies verwijderen: de cascade loopt door.
delete from public.batches where id = '40000000-0000-0000-0000-000000000001';
delete from public.formulas where id = '20000000-0000-0000-0000-000000000001';
do $$ begin
  if exists (select 1 from public.formula_versions where formula_id = '20000000-0000-0000-0000-000000000001') then raise exception 'cascade faalde'; end if;
end $$;
select 'ok: 0017' as result;
rollback;
