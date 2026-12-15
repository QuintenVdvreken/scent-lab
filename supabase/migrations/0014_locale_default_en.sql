-- English is the default language; Dutch is the extra option.
-- Existing profiles keep the language they chose. A new profile takes the language
-- the visitor used while signing up (sent as user metadata), and English otherwise.
alter table public.profiles alter column locale set default 'en';

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  chosen text := coalesce(new.raw_user_meta_data ->> 'locale', 'en');
begin
  insert into public.profiles (id, locale)
  values (new.id, case when chosen in ('nl', 'en') then chosen else 'en' end)
  on conflict do nothing;
  return new;
end $$;
