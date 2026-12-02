-- Marketplace: the design's categories (dashboards, landing pages and UI kits) next to the existing ones.
alter table public.templates drop constraint if exists templates_category_check;
alter table public.templates add constraint templates_category_check
  check (category in ('website','app','dashboard','landing','kit','component','other'));
