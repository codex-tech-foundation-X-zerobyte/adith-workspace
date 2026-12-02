-- Contact form: what the message is about and which company it is for. Company admins can read the messages sent to their company.
alter table public.contact_messages
  add column topic text check (topic in ('General', 'Start a project', 'Partnership', 'Press')),
  add column company_id uuid references public.companies(id) on delete set null;
create policy contact_read_company on public.contact_messages for select to authenticated
  using (company_id is not null and public.is_company_admin(company_id));
