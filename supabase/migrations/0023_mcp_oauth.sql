-- Sign in with ADITH for AI apps (OAuth 2.1 with PKCE): Claude, ChatGPT and other apps that connect by URL.
-- The person signs in to ADITH and chooses how much to allow; the app gets a short-lived access token (1 hour) and a refresh token (30 days).
-- Access tokens are ordinary api_tokens rows, so the checks in 0013 apply unchanged. Nothing here is readable by visitors or signed-in users directly.

alter table public.api_tokens add column kind text not null default 'personal' check (kind in ('personal','oauth'));
alter table public.api_tokens add column oauth_client_id uuid;

-- people may only create personal tokens themselves; the limit of 10 counts personal tokens (connected apps replace their own)
drop policy tokens_create on public.api_tokens;
create policy tokens_create on public.api_tokens for insert to authenticated
  with check (kind = 'personal' and oauth_client_id is null and user_id = auth.uid() and revoked_at is null and last_used_at is null
    and expires_at > now() and expires_at <= now() + interval '366 days'
    and (public.is_hq() or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.role not in ('client','vendor'))));
create or replace function public.api_tokens_after_insert() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'personal' and (select count(*) from public.api_tokens t where t.user_id = new.user_id and t.kind = 'personal' and t.revoked_at is null and t.expires_at > now()) > 10 then
    raise exception 'too many active tokens'; end if;
  perform public.log_event(case when new.kind = 'oauth' then 'api_token.connected' else 'api_token.created' end, 'api_token', new.id::text, new.company_id, jsonb_build_object('name', new.name, 'scope', new.scope));
  return new;
end $$;

create table public.oauth_clients (
  client_id uuid primary key default gen_random_uuid(),
  client_name text not null check (char_length(client_name) between 1 and 80),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 5),
  created_at timestamptz not null default now()
);
create table public.oauth_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  client_id uuid not null references public.oauth_clients(client_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  scope text not null check (scope in ('read','read_write')),
  company_id uuid references public.companies(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table public.oauth_refresh_tokens (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  client_id uuid not null references public.oauth_clients(client_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('read','read_write')),
  company_id uuid references public.companies(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.oauth_clients enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_refresh_tokens enable row level security;
revoke all on public.oauth_clients, public.oauth_codes, public.oauth_refresh_tokens from anon, authenticated;

-- an app registers itself (Dynamic Client Registration): exact https redirect addresses only (http only for localhost)
create function public.oauth_register(p_name text, p_redirects text[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare u text; cid uuid;
begin
  if char_length(coalesce(trim(p_name), '')) not between 1 and 80 then raise exception 'invalid_client_metadata'; end if;
  if p_redirects is null or cardinality(p_redirects) not between 1 and 5 then raise exception 'invalid_redirect_uri'; end if;
  foreach u in array p_redirects loop
    if char_length(u) > 500 or not (u ~ '^https://[^[:space:]#]+$' or u ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?(/[^[:space:]#]*)?$') then raise exception 'invalid_redirect_uri'; end if;
  end loop;
  delete from public.oauth_clients c where c.created_at < now() - interval '60 days' and not exists (select 1 from public.api_tokens t where t.oauth_client_id = c.client_id);
  if (select count(*) from public.oauth_clients) >= 5000 then raise exception 'too_many_clients'; end if;
  insert into public.oauth_clients (client_name, redirect_uris) values (trim(p_name), p_redirects) returning client_id into cid;
  return cid;
end $$;

create function public.oauth_client(p_id uuid) returns table (client_name text, redirect_uris text[]) language sql stable security definer set search_path = '' as $$
  select c.client_name, c.redirect_uris from public.oauth_clients c where c.client_id = p_id;
$$;

-- the signed-in person approves: store a one-time code (5 minutes). The staff check matches who may create personal tokens.
create function public.oauth_issue_code(p_client uuid, p_redirect text, p_challenge text, p_scope text, p_company uuid, p_code_hash text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not exists (select 1 from public.oauth_clients c where c.client_id = p_client and p_redirect = any (c.redirect_uris)) then raise exception 'invalid_request'; end if;
  if p_scope not in ('read','read_write') then raise exception 'invalid_scope'; end if;
  if not (public.is_hq() or exists (select 1 from public.memberships m where m.user_id = auth.uid() and m.role not in ('client','vendor'))) then raise exception 'not allowed'; end if;
  if p_company is not null and p_company not in (select public.mcp_companies(auth.uid(), null)) then raise exception 'not allowed'; end if;
  delete from public.oauth_codes where expires_at < now();
  insert into public.oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, scope, company_id, expires_at)
  values (p_code_hash, p_client, auth.uid(), p_redirect, p_challenge, p_scope, p_company, now() + interval '5 minutes');
end $$;

-- internal: replaces the app's previous access token and stores a new refresh token
create function public.oauth_mint(p_user uuid, p_client uuid, p_scope text, p_company uuid, p_access_hash text, p_prefix text, p_refresh_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  if not exists (select 1 from public.memberships m where m.user_id = p_user and m.role not in ('client','vendor')) then raise exception 'invalid_grant'; end if;
  select left('Connected: ' || c.client_name, 60) into nm from public.oauth_clients c where c.client_id = p_client;
  update public.api_tokens set revoked_at = now() where user_id = p_user and oauth_client_id = p_client and kind = 'oauth' and revoked_at is null;
  insert into public.api_tokens (user_id, name, token_hash, prefix, scope, company_id, expires_at, kind, oauth_client_id)
  values (p_user, coalesce(nm, 'Connected app'), p_access_hash, p_prefix, p_scope, p_company, now() + interval '1 hour', 'oauth', p_client);
  insert into public.oauth_refresh_tokens (token_hash, client_id, user_id, scope, company_id, expires_at)
  values (p_refresh_hash, p_client, p_user, p_scope, p_company, now() + interval '30 days');
  return jsonb_build_object('scope', p_scope);
end $$;

-- token endpoint, step 1: swap the one-time code (plus the proof from the app) for tokens
create function public.oauth_exchange_code(p_code_hash text, p_client uuid, p_redirect text, p_challenge text, p_access_hash text, p_prefix text, p_refresh_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.oauth_codes%rowtype;
begin
  select * into c from public.oauth_codes where code_hash = p_code_hash for update;
  if not found or c.expires_at < now() or c.client_id <> p_client or c.redirect_uri <> p_redirect or c.code_challenge <> p_challenge then raise exception 'invalid_grant'; end if;
  delete from public.oauth_codes where code_hash = p_code_hash;
  return public.oauth_mint(c.user_id, c.client_id, c.scope, c.company_id, p_access_hash, p_prefix, p_refresh_hash);
end $$;

-- token endpoint, step 2: a refresh token is used once and replaced
create function public.oauth_refresh_grant(p_old_hash text, p_client uuid, p_access_hash text, p_prefix text, p_new_refresh_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.oauth_refresh_tokens%rowtype;
begin
  select * into r from public.oauth_refresh_tokens where token_hash = p_old_hash for update;
  if not found or r.revoked_at is not null or r.expires_at < now() or r.client_id <> p_client then raise exception 'invalid_grant'; end if;
  update public.oauth_refresh_tokens set revoked_at = now() where token_hash = p_old_hash;
  return public.oauth_mint(r.user_id, r.client_id, r.scope, r.company_id, p_access_hash, p_prefix, p_new_refresh_hash);
end $$;

-- revoking a connected app's token also stops it from refreshing
create or replace function public.revoke_api_token(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.api_tokens%rowtype;
begin
  select * into t from public.api_tokens where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'not allowed'; end if;
  update public.api_tokens set revoked_at = now() where id = p_id and revoked_at is null;
  if t.oauth_client_id is not null then update public.oauth_refresh_tokens set revoked_at = now() where user_id = t.user_id and client_id = t.oauth_client_id and revoked_at is null; end if;
  perform public.log_event('api_token.revoked', 'api_token', p_id::text, t.company_id, jsonb_build_object('name', t.name));
end $$;

revoke all on function public.oauth_register, public.oauth_client, public.oauth_issue_code, public.oauth_mint, public.oauth_exchange_code, public.oauth_refresh_grant from public, anon, authenticated;
grant execute on function public.oauth_register, public.oauth_client, public.oauth_exchange_code, public.oauth_refresh_grant to anon, authenticated, service_role;
grant execute on function public.oauth_issue_code to authenticated;
