-- Ideeënbord per formule: vrije kaartjes (positie, kleur, tekst) als jsonb.
alter table public.formulas add column if not exists board jsonb;
