-- tripfreerider: shared trip data behind a trip password.
-- Tables live in the private schema "trip" (not exposed by the API).
-- The page only calls the three public functions below.
-- The password itself is NOT in this file; set it with:
--   update trip.secret set pass_hash = extensions.crypt('NEW-PASSWORD', extensions.gen_salt('bf', 10)) where id = 1;
--   delete from trip.sessions;   -- optional: sign everyone out

create extension if not exists pgcrypto with schema extensions;

create schema if not exists trip;
revoke all on schema trip from public, anon, authenticated;

create table if not exists trip.secret (
  id int primary key default 1 check (id = 1),
  pass_hash text not null
);
create table if not exists trip.sessions (
  token text primary key,
  name text not null,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create table if not exists trip.fails (
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists fails_ip_at on trip.fails (ip, at);
create sequence if not exists trip.rev_seq;
create table if not exists trip.docs (
  coll text not null,
  id text not null,
  data jsonb,                       -- null = deleted (kept so other devices see the delete)
  rev bigint not null,
  by text,
  updated_at timestamptz not null default now(),
  primary key (coll, id)
);
create index if not exists docs_rev on trip.docs (rev);

alter table trip.secret enable row level security;
alter table trip.sessions enable row level security;
alter table trip.fails enable row level security;
alter table trip.docs enable row level security;

-- who is calling (session token -> name); raises bad_session
create or replace function trip.who(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_seen timestamptz;
begin
  select s.name, s.last_seen into v_name, v_seen from trip.sessions s where s.token = p_token;
  if v_name is null or v_seen < now() - interval '180 days' then
    raise exception 'bad_session' using errcode = 'P0001';
  end if;
  if v_seen < now() - interval '1 hour' then
    update trip.sessions set last_seen = now() where token = p_token;
  end if;
  return v_name;
end $$;

create or replace function public.trip_login(p_pass text, p_name text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_ip text; v_hash text; v_tok text; v_name text;
begin
  v_ip := coalesce(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''), 'unknown');
  delete from trip.fails where at < now() - interval '1 day';
  if (select count(*) from trip.fails f where f.ip = v_ip and f.at > now() - interval '15 minutes') >= 8
     or (select count(*) from trip.fails f where f.at > now() - interval '1 hour') >= 300 then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  select s.pass_hash into v_hash from trip.secret s where s.id = 1;
  if v_hash is null or p_pass is null or extensions.crypt(p_pass, v_hash) <> v_hash then
    insert into trip.fails (ip) values (v_ip);
    perform pg_sleep(0.4);
    return json_build_object('ok', false);
  end if;
  v_name := left(trim(coalesce(p_name, '')), 40);
  if v_name = '' then v_name := '同行者'; end if;
  v_tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into trip.sessions (token, name) values (v_tok, v_name);
  return json_build_object('ok', true, 'token', v_tok, 'name', v_name);
end $$;

-- changes since a revision (since = 0: everything that exists)
create or replace function public.trip_sync(p_token text, p_since bigint) returns json
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_docs json; v_rev bigint;
begin
  v_name := trip.who(p_token);
  select coalesce(json_agg(json_build_object('c', d.coll, 'i', d.id, 'd', d.data, 'r', d.rev) order by d.rev), '[]'::json)
    into v_docs
    from trip.docs d
   where d.rev > coalesce(p_since, 0) and (coalesce(p_since, 0) > 0 or d.data is not null);
  select coalesce(max(d.rev), 0) into v_rev from trip.docs d;
  return json_build_object('rev', v_rev, 'name', v_name, 'docs', v_docs);
end $$;

-- p_mode: set | update | delete
create or replace function public.trip_write(p_token text, p_coll text, p_id text, p_data jsonb, p_mode text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_old jsonb; v_rev bigint; v_new jsonb;
begin
  v_name := trip.who(p_token);
  if p_coll is null or p_coll not in ('plan', 'todo', 'info') then raise exception 'bad_path' using errcode = 'P0001'; end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'bad_path' using errcode = 'P0001'; end if;
  if p_mode not in ('set', 'update', 'delete') then raise exception 'bad_mode' using errcode = 'P0001'; end if;
  if p_mode <> 'delete' and (p_data is null or jsonb_typeof(p_data) <> 'object') then raise exception 'bad_data' using errcode = 'P0001'; end if;
  if p_data is not null and pg_column_size(p_data) > 300000 then raise exception 'too_large' using errcode = 'P0001'; end if;
  select d.data into v_old from trip.docs d where d.coll = p_coll and d.id = p_id for update;
  if p_mode = 'update' then
    if v_old is null then raise exception 'not_found' using errcode = 'P0001'; end if;
    v_new := v_old || p_data;
  elsif p_mode = 'set' then
    v_new := p_data;
  else
    v_new := null;
  end if;
  if v_new is not null and not found and (select count(*) from trip.docs) >= 5000 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;
  v_rev := nextval('trip.rev_seq');
  insert into trip.docs (coll, id, data, rev, by, updated_at)
       values (p_coll, p_id, v_new, v_rev, v_name, now())
  on conflict (coll, id) do update set data = excluded.data, rev = excluded.rev, by = excluded.by, updated_at = now();
  return v_rev;
end $$;

revoke all on all functions in schema trip from public, anon, authenticated;
revoke all on function public.trip_login(text, text) from public;
revoke all on function public.trip_sync(text, bigint) from public;
revoke all on function public.trip_write(text, text, text, jsonb, text) from public;
grant execute on function public.trip_login(text, text) to anon, authenticated;
grant execute on function public.trip_sync(text, bigint) to anon, authenticated;
grant execute on function public.trip_write(text, text, text, jsonb, text) to anon, authenticated;
