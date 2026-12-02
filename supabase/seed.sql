with g as (insert into public.groups (name, tagline) values ('ADITH','Advancing Digital Innovation Through Humanity.') returning id)
insert into public.companies (group_id, slug, name, accent)
select g.id, v.slug, v.name, v.accent from g, (values
  ('sephry-tech','Sephry Tech Corp','#6D9BFF'),
  ('sterling-technologies','Sterling Technologies','#3DD6C3'),
  ('rizzbase','Rizzbase','#F87171')) as v(slug,name,accent);
-- Sterling Technologies and Rizzbase names may still change: edit here, or later with  update public.companies set name = '...' where slug = '...'; After creating your first user, grant HQ:
-- insert into public.memberships (user_id, role) values ('<your-auth-user-id>','group_owner');
