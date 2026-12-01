-- Per idee een eigen productiebord: volgorde, eigen labels en zichtbare fasen.
-- Leeg betekent: volg het bord uit de accountinstellingen.
alter table public.formulas add column if not exists board_stages jsonb;
