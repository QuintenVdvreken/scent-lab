-- Eigen tags per grondstof (bv. "favoriet", "bijbestellen", "zomer"). Zonder deze kolom verbergt de app de tags.
alter table public.materials add column if not exists tags text[] not null default '{}';
create index if not exists materials_tags_gin on public.materials using gin (tags);
