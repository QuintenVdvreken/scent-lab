-- Drempel voor “bijna op”: één instelling voor alles, met een eigen drempel per grondstof.
alter table public.profiles add column if not exists low_stock_g numeric not null default 5;
alter table public.materials add column if not exists low_stock_g numeric;
