-- Beveiliging aangescherpt na de audit van december 2026. Veilig om meerdere keren uit te voeren.

-- 1. Geurkaart en etiketontwerp: alleen voor een batch die echt van jou is.
--    Voorheen controleerde de policy enkel user_id, dus met andermans batch-id kon je diens publieke kaart vullen.
drop policy if exists "own rows" on public.batch_cards;
create policy "own rows" on public.batch_cards for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.batches b where b.id = batch_id and b.user_id = (select auth.uid()))
  );

drop policy if exists "own rows" on public.batch_label_designs;
create policy "own rows" on public.batch_label_designs for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.batches b where b.id = batch_id and b.user_id = (select auth.uid()))
  );

-- Rijen die al naar andermans batch verwijzen, gaan weg.
delete from public.batch_cards c using public.batches b where b.id = c.batch_id and b.user_id <> c.user_id;
delete from public.batch_label_designs d using public.batches b where b.id = d.batch_id and b.user_id <> d.user_id;

-- 2. Een vergrendelde batch: niet wijzigen, niet verwijderen, en ook de regels niet aanpassen.
--    Cascades (bv. een account verwijderen) mogen wel: die lopen in een geneste trigger.
create or replace function public.guard_locked_batch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.locked and pg_trigger_depth() <= 1 then
    raise exception 'Batch % is vergrendeld', old.number;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists batches_locked on public.batches;
create trigger batches_locked before update or delete on public.batches
  for each row execute function public.guard_locked_batch();

create or replace function public.guard_locked_batch_items() returns trigger
language plpgsql set search_path = '' as $$
declare locked_batch text;
begin
  if pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  select b.number into locked_batch from public.batches b
  where b.id = case when tg_op = 'DELETE' then old.batch_id else new.batch_id end and b.locked;
  if locked_batch is null and tg_op = 'UPDATE' then
    select b.number into locked_batch from public.batches b where b.id = old.batch_id and b.locked;
  end if;
  if locked_batch is not null then raise exception 'Batch % is vergrendeld', locked_batch; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists batch_items_locked on public.batch_items;
create trigger batch_items_locked before insert or update or delete on public.batch_items
  for each row execute function public.guard_locked_batch_items();

-- 3. Vaste search_path voor elke functie, en geen RPC-toegang tot wat geen RPC is.
do $$
begin
  if to_regprocedure('public.calendar_feed(uuid)') is not null then
    execute 'alter function public.calendar_feed(uuid) set search_path = ''''';
  end if;
  if to_regprocedure('public.create_batch(uuid, numeric, text)') is not null then
    execute 'alter function public.create_batch(uuid, numeric, text) set search_path = ''''';
  end if;
  if to_regprocedure('public.save_batch_weights(uuid, jsonb, text)') is not null then
    execute 'alter function public.save_batch_weights(uuid, jsonb, text) set search_path = ''''';
  end if;
end $$;
alter function public.public_batch(uuid) set search_path = '';

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.guard_locked_batch() from public, anon, authenticated;
revoke execute on function public.guard_locked_batch_items() from public, anon, authenticated;
revoke execute on function public.touch_formula() from public, anon, authenticated;
revoke execute on function public.touch_formula_parent() from public, anon, authenticated;

-- De keepalive-ping heeft geen extra rechten nodig.
create or replace function public.ping() returns timestamptz
language sql security invoker set search_path = '' as $$ select now() $$;
grant execute on function public.ping() to anon, authenticated;

-- 4. De publieke geurkaart levert alles wat /b/<token> toont, zodat die pagina de service-sleutel niet nodig heeft.
--    Nooit de formule, gewichten of notities.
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
    'label', b.label,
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

-- 5. PDF-opslag per grondstof: elke gebruiker in een eigen map (<user id>/...), net als de mediabucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('material-docs', 'material-docs', false, 8388608, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists "material docs own read" on storage.objects;
create policy "material docs own read" on storage.objects for select to authenticated
  using (bucket_id = 'material-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "material docs own insert" on storage.objects;
create policy "material docs own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'material-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "material docs own update" on storage.objects;
create policy "material docs own update" on storage.objects for update to authenticated
  using (bucket_id = 'material-docs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'material-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "material docs own delete" on storage.objects;
create policy "material docs own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'material-docs' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- De mediabucket: ook bij bijwerken moet het pad in je eigen map blijven.
drop policy if exists "media own update" on storage.objects;
create policy "media own update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
