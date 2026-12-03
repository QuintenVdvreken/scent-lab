-- Documentopslag per grondstof: PDF's (IFRA-certificaat, SDS, etc.) met deduplicatie op hash.
create table public.material_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  material_id uuid references public.materials(id) on delete cascade,
  filename text not null,
  file_hash text not null,                    -- SHA-256 van de bestandsinhoud
  file_size bigint not null,
  mime_type text not null default 'application/pdf',
  storage_path text not null,                 -- pad in Supabase Storage bucket 'material-docs'
  doc_type text check (doc_type in ('ifra','sds','combined','unknown')),
  extracted jsonb,                            -- geparseerde MaterialLookupHit (IFRA, allergenen, constituents, etc.)
  created_at timestamptz not null default now(),
  unique (user_id, file_hash)                 -- voorkomt dubbele uploads van hetzelfde bestand
);
alter table public.material_documents enable row level security;
create policy "own docs read" on public.material_documents for select to authenticated using (user_id = auth.uid());
create policy "own docs insert" on public.material_documents for insert to authenticated with check (user_id = auth.uid());
create policy "own docs delete" on public.material_documents for delete to authenticated using (user_id = auth.uid());
create index material_documents_material_idx on public.material_documents (material_id);
create index material_documents_hash_idx on public.material_documents (file_hash);
