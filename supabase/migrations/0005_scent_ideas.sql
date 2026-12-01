-- Geuren die je bij een idee wilt gebruiken, nog zonder gewicht: een lijst per notenpositie.
alter table public.formulas add column if not exists scent_ideas jsonb;
