-- Office RLS attack tests. Run as postgres after all migrations.
\set ON_ERROR_STOP on
insert into auth.users(id,email) values
('00000000-0000-4000-8000-000000000001','hq@test'),('00000000-0000-4000-8000-000000000002','a@test'),
('00000000-0000-4000-8000-000000000003','b@test'),('00000000-0000-4000-8000-000000000004','client@test')
on conflict do nothing;
insert into public.groups(id,name) values('00000000-0000-4000-8000-000000000900','ADITH') on conflict do nothing;
insert into public.companies(id,group_id,slug,name) values
('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000900','a-co','A Co'),
('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000900','b-co','B Co') on conflict do nothing;
insert into public.memberships(user_id,company_id,role) values
('00000000-0000-4000-8000-000000000001',null,'group_admin'),
('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000101','member'),
('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000102','member'),
('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000101','client');
grant select,insert,update,delete on all tables in schema public to authenticated;
grant usage,select on all sequences in schema public to authenticated;
-- A staff creates task in A assigned to self: allowed
set role authenticated; set request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
insert into public.tasks(company_id,title,assignee_id,priority) values('00000000-0000-4000-8000-000000000101','A task','00000000-0000-4000-8000-000000000002','high');
insert into public.office_presence(user_id,company_id,status,focus) values('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000101','online','work');
insert into public.daily_reports(user_id,company_id,accomplished) values('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000101','done things');
insert into public.office_decisions(company_id,title,body,created_by) values('00000000-0000-4000-8000-000000000101','Decision A','body','00000000-0000-4000-8000-000000000002');
-- attacks must fail / return 0
do $$ begin
 begin insert into public.tasks(company_id,title) values('00000000-0000-4000-8000-000000000102','cross company'); raise exception 'FAIL cross-company task insert'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin insert into public.tasks(company_id,title,assignee_id) values('00000000-0000-4000-8000-000000000101','bad assignee','00000000-0000-4000-8000-000000000003'); raise exception 'FAIL foreign assignee'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin insert into public.office_presence(user_id,company_id,status) values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000101','online') on conflict(user_id) do update set status='online'; raise exception 'FAIL forge presence'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 begin insert into public.github_repositories(company_id,repo,connected_by) values('00000000-0000-4000-8000-000000000101','evil/repo','00000000-0000-4000-8000-000000000002'); raise exception 'FAIL member github connect'; exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
 if (select count(*) from public.tasks where company_id='00000000-0000-4000-8000-000000000102')<>0 then raise exception 'FAIL cross read'; end if;
end $$;
reset role;
-- B staff cannot read A office data
set role authenticated; set request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
do $$ begin
 if (select count(*) from public.tasks)<>0 then raise exception 'FAIL B reads A tasks'; end if;
 if (select count(*) from public.office_decisions)<>0 then raise exception 'FAIL B reads A decisions'; end if;
 if (select count(*) from public.daily_reports)<>0 then raise exception 'FAIL B reads A reports'; end if;
 if (select count(*) from public.office_presence where user_id='00000000-0000-4000-8000-000000000002')<>0 then raise exception 'FAIL B reads A presence'; end if;
end $$;
reset role;
-- client excluded
set role authenticated; set request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
do $$ begin if (select count(*) from public.tasks)<>0 then raise exception 'FAIL client reads tasks'; end if; end $$;
reset role;
select 'OFFICE_RLS_TESTS_PASSED' as result;
