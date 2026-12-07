-- Laat gebruikers hun eigen gekoppelde PDF-documenten verplaatsen (bv. bij samenvoegen van dubbele grondstoffen).
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'material_documents'
      and policyname = 'own docs update'
  ) then
    create policy "own docs update"
      on public.material_documents
      for update
      to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;
