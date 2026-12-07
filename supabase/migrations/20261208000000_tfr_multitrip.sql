-- tripfreerider v2: many trips, each behind its own password(s).
-- Everything lives in the private schema "tfr"; the browser only calls the
-- public.tfr_* functions below (SECURITY DEFINER, fixed search_path).
-- No password is stored in this file.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists tfr;
revoke all on schema tfr from public, anon, authenticated;

create table if not exists tfr.trips (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  edit_hash text not null,
  view_hash text,
  pub_opts jsonb,                    -- null = not asking to be public
  pub_by text,
  created_at timestamptz not null default now(),
  last_active timestamptz not null default now()
);
create table if not exists tfr.sessions (
  token text primary key,
  trip_id text not null references tfr.trips(id) on delete cascade,
  name text not null,
  role text not null check (role in ('edit', 'view')),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists sessions_trip on tfr.sessions (trip_id);
create table if not exists tfr.members (
  trip_id text not null references tfr.trips(id) on delete cascade,
  name text not null,
  role text not null check (role in ('edit', 'view')),
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (trip_id, name)
);
create table if not exists tfr.votes (
  trip_id text not null references tfr.trips(id) on delete cascade,
  name text not null,
  agree boolean not null,
  at timestamptz not null default now(),
  primary key (trip_id, name)
);
create table if not exists tfr.fails (
  ip text not null,
  kind text not null,
  at timestamptz not null default now()
);
create index if not exists fails_ip_at on tfr.fails (ip, at);
create sequence if not exists tfr.rev_seq;
create table if not exists tfr.docs (
  trip_id text not null references tfr.trips(id) on delete cascade,
  coll text not null,
  id text not null,
  data jsonb,                        -- null = deleted (kept so other devices see it)
  rev bigint not null,
  by text,
  updated_at timestamptz not null default now(),
  primary key (trip_id, coll, id)
);
create index if not exists docs_trip_rev on tfr.docs (trip_id, rev);

alter table tfr.trips enable row level security;
alter table tfr.sessions enable row level security;
alter table tfr.members enable row level security;
alter table tfr.votes enable row level security;
alter table tfr.fails enable row level security;
alter table tfr.docs enable row level security;

create or replace function tfr.ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(nullif(trim(split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), ''), 'unknown')
$$;

-- throttle: raises 'locked' when this IP (or everybody) failed too often
create or replace function tfr.throttle(p_kind text, p_per_ip int, p_global int) returns void
language plpgsql set search_path = '' as $$
begin
  delete from tfr.fails where at < now() - interval '1 day';
  if (select count(*) from tfr.fails f where f.ip = tfr.ip() and f.kind = p_kind and f.at > now() - interval '15 minutes') >= p_per_ip
     or (select count(*) from tfr.fails f where f.kind = p_kind and f.at > now() - interval '1 hour') >= p_global then
    raise exception 'locked' using errcode = 'P0001';
  end if;
end $$;

create or replace function tfr.clean_name(p text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(left(regexp_replace(trim(coalesce(p, '')), '\s+', ' ', 'g'), 30), ''), '同行者')
$$;

-- token -> session; raises bad_session
create or replace function tfr.who(p_token text, out trip_id text, out name text, out role text)
language plpgsql security definer set search_path = '' as $$
declare v_seen timestamptz;
begin
  select s.trip_id, s.name, s.role, s.last_seen into trip_id, name, role, v_seen
    from tfr.sessions s where s.token = p_token;
  if trip_id is null or v_seen < now() - interval '365 days' then
    raise exception 'bad_session' using errcode = 'P0001';
  end if;
  if v_seen < now() - interval '1 hour' then
    update tfr.sessions set last_seen = now() where token = p_token;
    update tfr.members m set last_seen = now() where m.trip_id = who.trip_id and m.name = who.name;
    update tfr.trips t set last_active = now() where t.id = who.trip_id;
  end if;
end $$;

create or replace function tfr.new_session(p_trip text, p_name text, p_role text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_tok text; v_name text := tfr.clean_name(p_name);
begin
  v_tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into tfr.sessions (token, trip_id, name, role) values (v_tok, p_trip, v_name, p_role);
  insert into tfr.members (trip_id, name, role) values (p_trip, v_name, p_role)
    on conflict (trip_id, name) do update
      set last_seen = now(),
          role = case when tfr.members.role = 'edit' or excluded.role = 'edit' then 'edit' else 'view' end;
  return json_build_object('ok', true, 'trip', p_trip, 'token', v_tok, 'name', v_name, 'role', p_role);
end $$;

-- create a trip; returns a session for its creator
create or replace function public.tfr_create(p_pass text, p_name text, p_meta jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare v_id text; v_try int := 0; v_rev bigint;
begin
  perform tfr.throttle('create', 10, 300);
  if p_pass is null or length(p_pass) < 4 or length(p_pass) > 100 then raise exception 'bad_pass' using errcode = 'P0001'; end if;
  if p_meta is null or jsonb_typeof(p_meta) <> 'object' or pg_column_size(p_meta) > 20000 then raise exception 'bad_data' using errcode = 'P0001'; end if;
  insert into tfr.fails (ip, kind) values (tfr.ip(), 'create');  -- counts creations too
  loop
    v_id := lower(substr(translate(encode(extensions.gen_random_bytes(8), 'base64'), '+/=', ''), 1, 8));
    exit when v_id ~ '^[a-z0-9][a-z0-9-]{2,39}$' and not exists (select 1 from tfr.trips t where t.id = v_id);
    v_try := v_try + 1;
    if v_try > 20 then raise exception 'try_again' using errcode = 'P0001'; end if;
  end loop;
  insert into tfr.trips (id, edit_hash) values (v_id, extensions.crypt(p_pass, extensions.gen_salt('bf', 10)));
  v_rev := nextval('tfr.rev_seq');
  insert into tfr.docs (trip_id, coll, id, data, rev, by) values (v_id, 'meta', 'trip', p_meta, v_rev, tfr.clean_name(p_name));
  return tfr.new_session(v_id, p_name, 'edit');
end $$;

create or replace function public.tfr_login(p_trip text, p_pass text, p_name text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_edit text; v_view text; v_trip text := lower(trim(coalesce(p_trip, '')));
begin
  perform tfr.throttle('login', 8, 300);
  select t.edit_hash, t.view_hash into v_edit, v_view from tfr.trips t where t.id = v_trip;
  if v_edit is not null and p_pass is not null and extensions.crypt(p_pass, v_edit) = v_edit then
    return tfr.new_session(v_trip, p_name, 'edit');
  end if;
  if v_view is not null and p_pass is not null and extensions.crypt(p_pass, v_view) = v_view then
    return tfr.new_session(v_trip, p_name, 'view');
  end if;
  insert into tfr.fails (ip, kind) values (tfr.ip(), 'login');
  perform pg_sleep(0.4);
  return json_build_object('ok', false);
end $$;

create or replace function public.tfr_logout(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from tfr.sessions where token = p_token
$$;

-- personal items (todo/pack with scope 'p') of other people come back without their text
create or replace function tfr.view_doc(p_coll text, p_data jsonb, p_me text) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when p_data is not null and p_coll in ('todo', 'pack') and p_data ->> 'scope' = 'p'
         and coalesce(p_data ->> 'owner', '') <> p_me
      then jsonb_build_object('scope', 'p', 'owner', p_data ->> 'owner', 'done', coalesce(p_data -> 'done', 'false'::jsonb), 'hidden', true)
    else p_data end
$$;

create or replace function tfr.is_public(p_trip text) returns boolean
language sql stable security definer set search_path = '' as $$
  select t.pub_opts is not null
     and exists (select 1 from tfr.members m where m.trip_id = t.id and m.role = 'edit')
     and not exists (
       select 1 from tfr.members m
        where m.trip_id = t.id and m.role = 'edit'
          and not exists (select 1 from tfr.votes v where v.trip_id = t.id and v.name = m.name and v.agree))
  from tfr.trips t where t.id = p_trip
$$;

create or replace function tfr.pub_state(p_trip text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'opts', t.pub_opts,
    'by', t.pub_by,
    'votes', coalesce((select json_object_agg(v.name, v.agree) from tfr.votes v where v.trip_id = t.id), '{}'::json),
    'public', tfr.is_public(t.id))
  from tfr.trips t where t.id = p_trip
$$;


create or replace function public.tfr_sync(p_token text, p_since bigint) returns json
language plpgsql security definer set search_path = '' as $$
declare w record; v_docs json; v_rev bigint; v_members json;
begin
  select * into w from tfr.who(p_token);
  select coalesce(json_agg(json_build_object('c', d.coll, 'i', d.id, 'd', tfr.view_doc(d.coll, d.data, w.name),
                                             'r', d.rev, 'b', d.by, 'u', d.updated_at) order by d.rev), '[]'::json)
    into v_docs
    from tfr.docs d
   where d.trip_id = w.trip_id and d.rev > coalesce(p_since, 0) and (coalesce(p_since, 0) > 0 or d.data is not null);
  select coalesce(max(d.rev), 0) into v_rev from tfr.docs d where d.trip_id = w.trip_id;
  select coalesce(json_agg(json_build_object('name', m.name, 'role', m.role, 'seen', m.last_seen) order by m.joined_at), '[]'::json)
    into v_members from tfr.members m where m.trip_id = w.trip_id;
  return json_build_object('rev', v_rev, 'trip', w.trip_id, 'name', w.name, 'role', w.role,
                           'docs', v_docs, 'members', v_members, 'pub', tfr.pub_state(w.trip_id),
                           'hasView', (select t.view_hash is not null from tfr.trips t where t.id = w.trip_id));
end $$;

-- p_mode: set | update | delete
create or replace function public.tfr_write(p_token text, p_coll text, p_id text, p_data jsonb, p_mode text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare w record; v_old jsonb; v_new jsonb; v_rev bigint; v_exists boolean;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if p_coll is null or p_coll not in ('meta', 'day', 'todo', 'pack', 'exp', 'info') then raise exception 'bad_path' using errcode = 'P0001'; end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'bad_path' using errcode = 'P0001'; end if;
  if p_mode is null or p_mode not in ('set', 'update', 'delete') then raise exception 'bad_mode' using errcode = 'P0001'; end if;
  if p_mode <> 'delete' and (p_data is null or jsonb_typeof(p_data) <> 'object') then raise exception 'bad_data' using errcode = 'P0001'; end if;
  if p_data is not null and pg_column_size(p_data) > 200000 then raise exception 'too_large' using errcode = 'P0001'; end if;
  if p_coll = 'meta' and p_mode = 'delete' then raise exception 'bad_mode' using errcode = 'P0001'; end if;

  select d.data, true into v_old, v_exists from tfr.docs d
   where d.trip_id = w.trip_id and d.coll = p_coll and d.id = p_id for update;

  -- other people's personal items cannot be touched
  if v_old is not null and p_coll in ('todo', 'pack') and v_old ->> 'scope' = 'p' and coalesce(v_old ->> 'owner', '') <> w.name then
    raise exception 'not_yours' using errcode = 'P0001';
  end if;

  if p_mode = 'update' then
    if v_old is null then raise exception 'not_found' using errcode = 'P0001'; end if;
    v_new := v_old || p_data;
  elsif p_mode = 'set' then
    v_new := p_data;
  else
    v_new := null;
  end if;

  -- a personal item always belongs to whoever writes it
  if v_new is not null and p_coll in ('todo', 'pack') and v_new ->> 'scope' = 'p' then
    v_new := v_new || jsonb_build_object('owner', w.name);
  end if;

  if v_new is not null and v_exists is null
     and (select count(*) from tfr.docs d where d.trip_id = w.trip_id) >= 3000 then
    raise exception 'too_many' using errcode = 'P0001';
  end if;

  v_rev := nextval('tfr.rev_seq');
  insert into tfr.docs (trip_id, coll, id, data, rev, by, updated_at)
       values (w.trip_id, p_coll, p_id, v_new, v_rev, w.name, now())
  on conflict (trip_id, coll, id) do update set data = excluded.data, rev = excluded.rev, by = excluded.by, updated_at = now();
  return v_rev;
end $$;

-- change the edit or view password (edit members only). p_new null/'' removes the view password.
create or replace function public.tfr_set_pass(p_token text, p_kind text, p_new text) returns void
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if p_kind = 'edit' then
    if p_new is null or length(p_new) < 4 or length(p_new) > 100 then raise exception 'bad_pass' using errcode = 'P0001'; end if;
    update tfr.trips set edit_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = w.trip_id;
    delete from tfr.sessions s where s.trip_id = w.trip_id and s.token <> p_token;
  elsif p_kind = 'view' then
    if coalesce(p_new, '') = '' then
      update tfr.trips set view_hash = null where id = w.trip_id;
      delete from tfr.sessions s where s.trip_id = w.trip_id and s.role = 'view';
    else
      if length(p_new) < 4 or length(p_new) > 100 then raise exception 'bad_pass' using errcode = 'P0001'; end if;
      update tfr.trips set view_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = w.trip_id;
      delete from tfr.sessions s where s.trip_id = w.trip_id and s.role = 'view';
    end if;
  else
    raise exception 'bad_kind' using errcode = 'P0001';
  end if;
end $$;

-- ask for the trip to be public with these options (resets everyone's vote, counts as the asker's yes);
-- p_opts null withdraws the request.
create or replace function public.tfr_pub_request(p_token text, p_opts jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare w record; v_opts jsonb;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  delete from tfr.votes v where v.trip_id = w.trip_id;
  if p_opts is null then
    update tfr.trips set pub_opts = null, pub_by = null where id = w.trip_id;
  else
    if jsonb_typeof(p_opts) <> 'object' then raise exception 'bad_data' using errcode = 'P0001'; end if;
    v_opts := jsonb_build_object(
      'notes', coalesce((p_opts ->> 'notes')::boolean, false),
      'stays', coalesce((p_opts ->> 'stays')::boolean, false),
      'author', case when p_opts ->> 'author' = 'name' then 'name' else 'anon' end,
      'budget', case when p_opts ->> 'budget' = 'range' then 'range' else 'none' end);
    update tfr.trips set pub_opts = v_opts, pub_by = w.name where id = w.trip_id;
    insert into tfr.votes (trip_id, name, agree) values (w.trip_id, w.name, true);
  end if;
  return tfr.pub_state(w.trip_id);
end $$;

create or replace function public.tfr_pub_vote(p_token text, p_agree boolean) returns json
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if (select t.pub_opts from tfr.trips t where t.id = w.trip_id) is null then raise exception 'no_request' using errcode = 'P0001'; end if;
  insert into tfr.votes (trip_id, name, agree) values (w.trip_id, w.name, coalesce(p_agree, false))
    on conflict (trip_id, name) do update set agree = excluded.agree, at = now();
  return tfr.pub_state(w.trip_id);
end $$;

-- per-person spend shown only as a rounded range
create or replace function tfr.budget_range(p_trip text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare v_total numeric; v_n int; v_pp numeric; v_base numeric; v_m numeric; v_step numeric; v_lo numeric; v_cur text;
begin
  select coalesce(sum(case when (d.data ->> 'base') ~ '^[0-9]+(\.[0-9]+)?$' then (d.data ->> 'base')::numeric else 0 end), 0)
    into v_total from tfr.docs d
   where d.trip_id = p_trip and d.coll = 'exp' and d.data is not null and coalesce(d.data ->> 'split', 'all') = 'all';
  select count(*) into v_n from tfr.members m where m.trip_id = p_trip and m.role = 'edit';
  select d.data ->> 'cur' into v_cur from tfr.docs d where d.trip_id = p_trip and d.coll = 'meta' and d.id = 'trip';
  if v_total <= 0 or v_n = 0 then return null; end if;
  v_pp := v_total / v_n;
  v_base := power(10, floor(log(10, v_pp)));
  v_m := v_pp / v_base;
  v_step := v_base * case when v_m < 2 then 0.5 when v_m < 5 then 1 else 2.5 end;
  v_lo := floor(v_pp / v_step) * v_step;
  return json_build_object('lo', v_lo, 'hi', v_lo + v_step, 'cur', coalesce(v_cur, 'HKD'));
end $$;

-- the public part of a trip: day titles, stops and routes only
create or replace function tfr.public_doc(p_trip text, p_full boolean) returns json
language plpgsql stable security definer set search_path = '' as $$
declare v_opts jsonb; v_meta jsonb; v_days json; v_by text;
begin
  select t.pub_opts, t.pub_by into v_opts, v_by from tfr.trips t where t.id = p_trip;
  select d.data into v_meta from tfr.docs d where d.trip_id = p_trip and d.coll = 'meta' and d.id = 'trip';
  select coalesce(json_agg(json_build_object(
           'id', d.id,
           'title', d.data ->> 'title',
           'stay', case when (v_opts ->> 'stays')::boolean then d.data -> 'stay' -> 'name' else null end,
           'km', d.data -> 'route' -> 'km',
           'min', d.data -> 'route' -> 'min',
           'poly', case when p_full then d.data -> 'route' -> 'poly' else null end,
           'stops', (select coalesce(json_agg(json_build_object(
                         'name', s ->> 'name', 'lon', s -> 'lon', 'lat', s -> 'lat', 'dur', s -> 'dur',
                         'note', case when (v_opts ->> 'notes')::boolean then s ->> 'note' else null end) order by o), '[]'::json)
                       from jsonb_array_elements(coalesce(d.data -> 'stops', '[]'::jsonb)) with ordinality as x(s, o))
         ) order by d.id), '[]'::json)
    into v_days
    from tfr.docs d where d.trip_id = p_trip and d.coll = 'day' and d.data is not null;
  return json_build_object(
    'id', p_trip,
    'name', v_meta ->> 'name',
    'dest', v_meta ->> 'dest',
    'month', left(coalesce(v_meta ->> 'start', ''), 7),
    'nights', v_meta -> 'nights',
    'transport', v_meta ->> 'transport',
    'author', case when v_opts ->> 'author' = 'name' then v_by else null end,
    'budget', case when v_opts ->> 'budget' = 'range' then tfr.budget_range(p_trip) else null end,
    'days', v_days);
end $$;

create or replace function public.tfr_public_list(p_q text, p_offset int) returns json
language plpgsql stable security definer set search_path = '' as $$
declare v json; v_q text := '%' || lower(left(trim(coalesce(p_q, '')), 40)) || '%';
begin
  select coalesce(json_agg(x.j), '[]'::json) into v from (
    select tfr.public_doc(t.id, false) as j
      from tfr.trips t
      join tfr.docs m on m.trip_id = t.id and m.coll = 'meta' and m.id = 'trip'
     where t.pub_opts is not null and tfr.is_public(t.id)
       and (lower(coalesce(m.data ->> 'name', '')) like v_q or lower(coalesce(m.data ->> 'dest', '')) like v_q)
     order by t.last_active desc
     limit 24 offset greatest(coalesce(p_offset, 0), 0)) x;
  return v;
end $$;

create or replace function public.tfr_public_get(p_trip text) returns json
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from tfr.trips t where t.id = p_trip and t.pub_opts is not null) or not tfr.is_public(p_trip) then
    return null;
  end if;
  return tfr.public_doc(p_trip, true);
end $$;

-- delete the whole trip (edit members; the trip's name must be typed to confirm)
create or replace function public.tfr_delete(p_token text, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare w record; v_name text;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  select d.data ->> 'name' into v_name from tfr.docs d where d.trip_id = w.trip_id and d.coll = 'meta' and d.id = 'trip';
  if p_confirm is null or trim(p_confirm) <> trim(coalesce(v_name, '')) then raise exception 'bad_confirm' using errcode = 'P0001'; end if;
  delete from tfr.trips where id = w.trip_id;
end $$;

-- public app settings (e.g. the Mapbox public token), kept out of the git repo
create table if not exists tfr.config (key text primary key, value text not null);
alter table tfr.config enable row level security;
create or replace function public.tfr_config() returns json
language sql stable security definer set search_path = '' as $$
  select coalesce(json_object_agg(c.key, c.value), '{}'::json) from tfr.config c where c.key in ('mapbox_token')
$$;

revoke all on all functions in schema tfr from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.tfr_create(text, text, jsonb)', 'public.tfr_login(text, text, text)', 'public.tfr_logout(text)',
    'public.tfr_sync(text, bigint)', 'public.tfr_write(text, text, text, jsonb, text)', 'public.tfr_set_pass(text, text, text)',
    'public.tfr_pub_request(text, jsonb)', 'public.tfr_pub_vote(text, boolean)', 'public.tfr_public_list(text, int)',
    'public.tfr_public_get(text)', 'public.tfr_delete(text, text)', 'public.tfr_config()']
  loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
