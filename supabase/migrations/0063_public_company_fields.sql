-- Public company page description/logo never showed (Samuel, 21 Dec 2026):
-- the anon role was only granted select on (slug, name, accent) in 0002,
-- so the public page's query for id/public_description/public_image was
-- refused, the row came back empty, and the page fell back to
-- "Description coming soon" with no logo — for every company, including
-- Rizzbase which already had both fields set. Grant exactly the public
-- fields; nothing else on companies becomes public.
grant select (id, slug, name, accent, public_description, public_image)
  on public.companies to anon;
