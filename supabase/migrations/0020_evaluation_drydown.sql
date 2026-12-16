-- Korte drydown-notitie per beoordeling (ruikschema tijdens het rijpen). Veilig om meerdere keren uit te voeren.
-- Staat in evaluations (privé, RLS "own rows"), nooit in batches.label: dat deel kan publiek worden via de geurkaart.
alter table public.evaluations add column if not exists drydown jsonb;

comment on column public.evaluations.drydown is
  'Drydown-notitie: {day, medium, opening[], heart[], drydown[], longevityH, projection, rating, items{material_id:{balance}}, offNotes, verdict}. Privé.';
