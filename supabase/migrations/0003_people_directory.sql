-- Show people by name and email in the workspace; company admins may see people in their own company
alter table public.profiles add column email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email) values (new.id, new.raw_user_meta_data->>'full_name', new.email);
  return new;
end $$;

create policy profiles_company_admin on public.profiles for select to authenticated using (
  exists (select 1 from public.memberships m
    where m.user_id = profiles.id and m.company_id is not null and public.is_company_admin(m.company_id))
);
