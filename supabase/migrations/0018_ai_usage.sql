-- AI-gebruik per gebruiker: limiet per minuut en per dag voor Lumen en het uitlezen van documenten. Veilig om meerdere keren uit te voeren.

-- 1. Logboek van AI-oproepen. Alleen de tijd en de functie, nooit de inhoud van de vraag.
create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  route text not null,
  at timestamptz not null default now()
);
create index if not exists ai_usage_user_at_idx on public.ai_usage (user_id, at desc);

-- 2. Je mag je eigen gebruik lezen, maar niet schrijven of wissen: anders zet je je eigen limiet terug.
--    Schrijven gebeurt alleen via ai_take hieronder (security definer).
alter table public.ai_usage enable row level security;
drop policy if exists "own usage read" on public.ai_usage;
create policy "own usage read" on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on table public.ai_usage from anon;
revoke insert, update, delete, truncate, references, trigger on table public.ai_usage from authenticated;
grant select on table public.ai_usage to authenticated;

-- 3. Eén oproep "neemt" een plaats: controleert de limieten en schrijft de rij in dezelfde transactie.
--    De gebruiker komt uit auth.uid(), nooit uit een parameter. Een advisory lock per gebruiker voorkomt dat
--    twee gelijktijdige oproepen allebei de laatste plaats krijgen. Een dag loopt van middernacht tot middernacht
--    in Brussel, zodat "morgen kan het weer" klopt. Oude rijen (ouder dan 2 dagen) worden meteen opgeruimd.
create or replace function public.ai_take(p_route text, p_per_min int, p_per_day int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_route text := left(coalesce(nullif(btrim(p_route), ''), 'other'), 40);
  v_per_min int := greatest(1, least(coalesce(p_per_min, 1), 120));
  v_per_day int := greatest(1, least(coalesce(p_per_day, 1), 1000));
  v_total_day constant int := 200;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'Europe/Brussels')) at time zone 'Europe/Brussels';
  v_next_day timestamptz := (date_trunc('day', now() at time zone 'Europe/Brussels') + interval '1 day') at time zone 'Europe/Brussels';
  v_min int;
  v_day int;
  v_all int;
  v_oldest timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'scope', 'auth', 'retry_after', 0);
  end if;

  perform pg_advisory_xact_lock(hashtext('ai_take:' || v_uid::text));

  delete from public.ai_usage where user_id = v_uid and at < now() - interval '2 days';

  select
    count(*) filter (where route = v_route and at > now() - interval '1 minute'),
    count(*) filter (where route = v_route and at >= v_day_start),
    count(*) filter (where at >= v_day_start)
  into v_min, v_day, v_all
  from public.ai_usage
  where user_id = v_uid and at >= least(v_day_start, now() - interval '1 minute');

  if v_day >= v_per_day or v_all >= v_total_day then
    return jsonb_build_object('ok', false, 'scope', 'day',
      'retry_after', greatest(1, ceil(extract(epoch from (v_next_day - now()))))::int);
  end if;

  if v_min >= v_per_min then
    select min(at) into v_oldest from public.ai_usage
      where user_id = v_uid and route = v_route and at > now() - interval '1 minute';
    return jsonb_build_object('ok', false, 'scope', 'minute',
      'retry_after', greatest(1, ceil(extract(epoch from (v_oldest + interval '1 minute' - now()))))::int);
  end if;

  insert into public.ai_usage (user_id, route) values (v_uid, v_route);
  return jsonb_build_object('ok', true, 'scope', null, 'retry_after', 0);
end
$$;
revoke all on function public.ai_take(text, int, int) from public;
revoke all on function public.ai_take(text, int, int) from anon;
grant execute on function public.ai_take(text, int, int) to authenticated;
