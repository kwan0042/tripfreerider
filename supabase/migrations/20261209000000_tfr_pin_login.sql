-- tripfreerider v2: per-member accounts (name + 4-digit PIN) behind the trip password.
--   trip code + trip password  -> tfr_gate  -> short-lived gate token + member list (names only)
--   gate + name + PIN          -> tfr_pin_login  (a member without a PIN sets it here at first login)
--   gate + new name + PIN      -> tfr_pin_join   (only while the owner allows self-join)
--   trip code + recovery code  -> tfr_owner_recover (owner resets their own PIN)
-- The trip creator is the owner (tfr.trips.owner): only the owner manages members, PINs, roles,
-- the trip password, self-join and deletion. The view-only password is gone; roles are per member.
-- PINs and recovery codes are stored as bcrypt hashes only. No secret is stored in this file.

-- ---------- schema ----------
alter table tfr.members add column if not exists pin_hash text;
alter table tfr.members add column if not exists fail_count int not null default 0;
alter table tfr.members add column if not exists locked_until timestamptz;
alter table tfr.trips add column if not exists owner text;
alter table tfr.trips add column if not exists allow_join boolean not null default true;
alter table tfr.trips add column if not exists recovery_hash text;
alter table tfr.trips drop column if exists view_hash;

create table if not exists tfr.gates (
  token text primary key,
  trip_id text not null references tfr.trips(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists gates_trip on tfr.gates (trip_id);
alter table tfr.gates enable row level security;

-- ---------- old functions ----------
drop function if exists public.tfr_login(text, text, text);          -- let anyone act as any name
drop function if exists public.tfr_create(text, text, jsonb);
drop function if exists public.tfr_set_pass(text, text, text);       -- had the view-password part
drop function if exists public.tfr_logout(text);                     -- now returns a gate
drop function if exists tfr.new_session(text, text, text);

-- ---------- helpers ----------
create or replace function tfr.pin_ok(p text) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(p, '') ~ '^[0-9]{4}$' $$;

create or replace function tfr.norm_code(p text) returns text
language sql immutable set search_path = '' as $$ select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g')) $$;

-- 16 characters from a 32-letter alphabet (no I/O/0/1) = 80 bits, shown as XXXX-XXXX-XXXX-XXXX
create or replace function tfr.recovery_code() returns text
language plpgsql volatile set search_path = '' as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(16); s text := ''; i int;
begin
  for i in 0..15 loop
    s := s || substr(a, (get_byte(b, i) % 32) + 1, 1);
    if i in (3, 7, 11) then s := s || '-'; end if;
  end loop;
  return s;
end $$;

create or replace function tfr.new_gate(p_trip text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_tok text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  delete from tfr.gates g where g.created_at < now() - interval '1 day';
  insert into tfr.gates (token, trip_id) values (v_tok, p_trip);
  return v_tok;
end $$;

-- gate token -> trip id; raises bad_gate (gates last 2 hours)
create or replace function tfr.gate_trip(p_gate text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  select g.trip_id into v from tfr.gates g where g.token = p_gate and g.created_at > now() - interval '2 hours';
  if v is null then raise exception 'bad_gate' using errcode = 'P0001'; end if;
  return v;
end $$;

-- what the 「你是誰？」 screen needs: member names, whether each has a PIN, who owns the trip, self-join switch
create or replace function tfr.whois(p_trip text, p_gate text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('ok', true, 'trip', t.id, 'gate', p_gate, 'owner', t.owner, 'join', t.allow_join,
    'members', coalesce((select json_agg(json_build_object('name', m.name, 'pin', m.pin_hash is not null) order by m.joined_at)
                           from tfr.members m where m.trip_id = t.id), '[]'::json))
  from tfr.trips t where t.id = p_trip
$$;

create or replace function tfr.new_session(p_trip text, p_name text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_tok text := encode(extensions.gen_random_bytes(24), 'hex'); v_role text;
begin
  select m.role into v_role from tfr.members m where m.trip_id = p_trip and m.name = p_name;
  if v_role is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  insert into tfr.sessions (token, trip_id, name, role) values (v_tok, p_trip, p_name, v_role);
  update tfr.members m set last_seen = now() where m.trip_id = p_trip and m.name = p_name;
  return json_build_object('ok', true, 'trip', p_trip, 'token', v_tok, 'name', p_name, 'role', v_role,
                           'owner', (select t.owner from tfr.trips t where t.id = p_trip));
end $$;

-- token -> session of the trip owner; raises not_owner
create or replace function tfr.owner_who(p_token text, out trip_id text, out name text)
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.who(p_token);
  if not exists (select 1 from tfr.trips t where t.id = w.trip_id and t.owner = w.name) then
    raise exception 'not_owner' using errcode = 'P0001';
  end if;
  trip_id := w.trip_id; name := w.name;
end $$;

-- a wrong PIN for member m: count it, lock for 15 minutes at the 5th, return the answer for the browser
create or replace function tfr.pin_fail(p_trip text, p_name text, p_count int) returns json
language plpgsql security definer set search_path = '' as $$
begin
  insert into tfr.fails (ip, kind) values (tfr.ip(), 'pin');
  perform pg_sleep(0.3);
  if p_count + 1 >= 5 then
    update tfr.members m set fail_count = 0, locked_until = now() + interval '15 minutes' where m.trip_id = p_trip and m.name = p_name;
    return json_build_object('ok', false, 'err', 'member_locked', 'until', now() + interval '15 minutes');
  end if;
  update tfr.members m set fail_count = p_count + 1 where m.trip_id = p_trip and m.name = p_name;
  return json_build_object('ok', false, 'err', 'bad_pin', 'left', 4 - p_count);
end $$;

-- ---------- entry: trip password -> gate ----------
create or replace function public.tfr_gate(p_trip text, p_pass text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_hash text; v_trip text := lower(trim(coalesce(p_trip, '')));
begin
  perform tfr.throttle('login', 8, 300);
  select t.edit_hash into v_hash from tfr.trips t where t.id = v_trip;
  if v_hash is not null and p_pass is not null and extensions.crypt(p_pass, v_hash) = v_hash then
    return tfr.whois(v_trip, tfr.new_gate(v_trip));
  end if;
  insert into tfr.fails (ip, kind) values (tfr.ip(), 'login');
  perform pg_sleep(0.4);
  return json_build_object('ok', false);
end $$;

-- refresh the member list for a gate this device still holds
create or replace function public.tfr_whois(p_gate text) returns json
language plpgsql security definer set search_path = '' as $$
begin
  return tfr.whois(tfr.gate_trip(p_gate), p_gate);
end $$;

-- ---------- 「你是誰？」 ----------
create or replace function public.tfr_pin_login(p_gate text, p_name text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_trip text; m record;
begin
  perform tfr.throttle('pin', 20, 600);
  v_trip := tfr.gate_trip(p_gate);
  if not tfr.pin_ok(p_pin) then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  select x.name, x.pin_hash, x.fail_count, x.locked_until into m
    from tfr.members x where x.trip_id = v_trip and x.name = p_name for update;
  if m.name is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  if m.locked_until is not null and m.locked_until > now() then
    return json_build_object('ok', false, 'err', 'member_locked', 'until', m.locked_until);
  end if;
  if m.pin_hash is null then                       -- first login: this PIN becomes the member's PIN
    update tfr.members x set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), fail_count = 0, locked_until = null
     where x.trip_id = v_trip and x.name = m.name;
    return tfr.new_session(v_trip, m.name);
  end if;
  if extensions.crypt(p_pin, m.pin_hash) = m.pin_hash then
    update tfr.members x set fail_count = 0, locked_until = null where x.trip_id = v_trip and x.name = m.name;
    return tfr.new_session(v_trip, m.name);
  end if;
  return tfr.pin_fail(v_trip, m.name, m.fail_count);
end $$;

create or replace function public.tfr_pin_join(p_gate text, p_name text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_trip text; v_name text;
begin
  perform tfr.throttle('join', 20, 300);
  v_trip := tfr.gate_trip(p_gate);
  if not (select t.allow_join from tfr.trips t where t.id = v_trip) then raise exception 'join_closed' using errcode = 'P0001'; end if;
  if trim(coalesce(p_name, '')) = '' then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if not tfr.pin_ok(p_pin) then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  v_name := tfr.clean_name(p_name);
  if exists (select 1 from tfr.members m where m.trip_id = v_trip and lower(m.name) = lower(v_name)) then
    raise exception 'name_taken' using errcode = 'P0001';
  end if;
  if (select count(*) from tfr.members m where m.trip_id = v_trip) >= 50 then raise exception 'too_many_members' using errcode = 'P0001'; end if;
  insert into tfr.fails (ip, kind) values (tfr.ip(), 'join');      -- counts joins too
  insert into tfr.members (trip_id, name, role, pin_hash) values (v_trip, v_name, 'edit', extensions.crypt(p_pin, extensions.gen_salt('bf', 10)));
  return tfr.new_session(v_trip, v_name);
end $$;

-- any member: change own PIN (needs the current one; wrong answers count towards the lock)
create or replace function public.tfr_set_pin(p_token text, p_old text, p_new text) returns json
language plpgsql security definer set search_path = '' as $$
declare w record; m record;
begin
  perform tfr.throttle('pin', 20, 600);
  select * into w from tfr.who(p_token);
  if not tfr.pin_ok(p_new) then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  select x.pin_hash, x.fail_count, x.locked_until into m from tfr.members x where x.trip_id = w.trip_id and x.name = w.name for update;
  if m.locked_until is not null and m.locked_until > now() then
    return json_build_object('ok', false, 'err', 'member_locked', 'until', m.locked_until);
  end if;
  if m.pin_hash is not null and (p_old is null or extensions.crypt(p_old, m.pin_hash) <> m.pin_hash) then
    return tfr.pin_fail(w.trip_id, w.name, m.fail_count);
  end if;
  update tfr.members x set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)), fail_count = 0, locked_until = null
   where x.trip_id = w.trip_id and x.name = w.name;
  delete from tfr.sessions s where s.trip_id = w.trip_id and s.name = w.name and s.token <> p_token;
  return json_build_object('ok', true);
end $$;

-- owner: trip code + recovery code -> new PIN; ends the owner's other sessions and returns a new one
create or replace function public.tfr_owner_recover(p_trip text, p_code text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_trip text := lower(trim(coalesce(p_trip, ''))); v_hash text; v_owner text;
begin
  perform tfr.throttle('recover', 5, 100);
  if not tfr.pin_ok(p_pin) then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  select t.recovery_hash, t.owner into v_hash, v_owner from tfr.trips t where t.id = v_trip;
  if v_hash is null or v_owner is null or extensions.crypt(tfr.norm_code(p_code), v_hash) <> v_hash then
    insert into tfr.fails (ip, kind) values (tfr.ip(), 'recover');
    perform pg_sleep(0.4);
    return json_build_object('ok', false);
  end if;
  insert into tfr.members (trip_id, name, role) values (v_trip, v_owner, 'edit') on conflict (trip_id, name) do update set role = 'edit';
  update tfr.members m set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), fail_count = 0, locked_until = null
   where m.trip_id = v_trip and m.name = v_owner;
  delete from tfr.sessions s where s.trip_id = v_trip and s.name = v_owner;
  return tfr.new_session(v_trip, v_owner);
end $$;

-- end this device's session; hands back a fresh gate so the device can go straight to 「你是誰？」
create or replace function public.tfr_logout(p_token text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_trip text;
begin
  select s.trip_id into v_trip from tfr.sessions s where s.token = p_token;
  if v_trip is null then return null; end if;
  delete from tfr.sessions where token = p_token;
  return tfr.whois(v_trip, tfr.new_gate(v_trip));
end $$;

-- ---------- create ----------
create or replace function public.tfr_create(p_pass text, p_name text, p_pin text, p_meta jsonb) returns json
language plpgsql security definer set search_path = '' as $$
declare v_id text; v_try int := 0; v_rev bigint; v_name text; v_code text := tfr.recovery_code();
begin
  perform tfr.throttle('create', 10, 300);
  if p_pass is null or length(p_pass) < 4 or length(p_pass) > 100 then raise exception 'bad_pass' using errcode = 'P0001'; end if;
  if trim(coalesce(p_name, '')) = '' then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if not tfr.pin_ok(p_pin) then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  if p_meta is null or jsonb_typeof(p_meta) <> 'object' or pg_column_size(p_meta) > 20000 then raise exception 'bad_data' using errcode = 'P0001'; end if;
  v_name := tfr.clean_name(p_name);
  insert into tfr.fails (ip, kind) values (tfr.ip(), 'create');  -- counts creations too
  loop
    v_id := lower(substr(translate(encode(extensions.gen_random_bytes(8), 'base64'), '+/=', ''), 1, 8));
    exit when v_id ~ '^[a-z0-9][a-z0-9-]{2,39}$' and not exists (select 1 from tfr.trips t where t.id = v_id);
    v_try := v_try + 1;
    if v_try > 20 then raise exception 'try_again' using errcode = 'P0001'; end if;
  end loop;
  insert into tfr.trips (id, edit_hash, owner, recovery_hash)
       values (v_id, extensions.crypt(p_pass, extensions.gen_salt('bf', 10)), v_name, extensions.crypt(tfr.norm_code(v_code), extensions.gen_salt('bf', 10)));
  insert into tfr.members (trip_id, name, role, pin_hash) values (v_id, v_name, 'edit', extensions.crypt(p_pin, extensions.gen_salt('bf', 10)));
  v_rev := nextval('tfr.rev_seq');
  insert into tfr.docs (trip_id, coll, id, data, rev, by) values (v_id, 'meta', 'trip', p_meta, v_rev, v_name);
  return (tfr.new_session(v_id, v_name)::jsonb || jsonb_build_object('recovery', v_code))::json;
end $$;

-- ---------- sync (adds owner / join / pin state, drops hasView) ----------
create or replace function public.tfr_sync(p_token text, p_since bigint) returns json
language plpgsql security definer set search_path = '' as $$
declare w record; v_docs json; v_rev bigint; v_members json; v_owner text; v_join boolean;
begin
  select * into w from tfr.who(p_token);
  select t.owner, t.allow_join into v_owner, v_join from tfr.trips t where t.id = w.trip_id;
  select coalesce(json_agg(json_build_object('c', d.coll, 'i', d.id, 'd', tfr.view_doc(d.coll, d.data, w.name),
                                             'r', d.rev, 'b', d.by, 'u', d.updated_at) order by d.rev), '[]'::json)
    into v_docs
    from tfr.docs d
   where d.trip_id = w.trip_id and d.rev > coalesce(p_since, 0) and (coalesce(p_since, 0) > 0 or d.data is not null);
  select coalesce(max(d.rev), 0) into v_rev from tfr.docs d where d.trip_id = w.trip_id;
  select coalesce(json_agg(json_build_object('name', m.name, 'role', m.role, 'seen', m.last_seen, 'pin', m.pin_hash is not null,
                                             'locked', coalesce(m.locked_until > now(), false)) order by m.joined_at), '[]'::json)
    into v_members from tfr.members m where m.trip_id = w.trip_id;
  return json_build_object('rev', v_rev, 'trip', w.trip_id, 'name', w.name, 'role', w.role, 'owner', v_owner, 'join', v_join,
                           'docs', v_docs, 'members', v_members, 'pub', tfr.pub_state(w.trip_id));
end $$;

-- ---------- owner only ----------
create or replace function public.tfr_member_add(p_token text, p_name text, p_pin text, p_role text) returns json
language plpgsql security definer set search_path = '' as $$
declare w record; v_name text;
begin
  select * into w from tfr.owner_who(p_token);
  if trim(coalesce(p_name, '')) = '' then raise exception 'bad_name' using errcode = 'P0001'; end if;
  if coalesce(p_pin, '') <> '' and not tfr.pin_ok(p_pin) then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  if coalesce(p_role, 'edit') not in ('edit', 'view') then raise exception 'bad_role' using errcode = 'P0001'; end if;
  v_name := tfr.clean_name(p_name);
  if exists (select 1 from tfr.members m where m.trip_id = w.trip_id and lower(m.name) = lower(v_name)) then
    raise exception 'name_taken' using errcode = 'P0001';
  end if;
  if (select count(*) from tfr.members m where m.trip_id = w.trip_id) >= 50 then raise exception 'too_many_members' using errcode = 'P0001'; end if;
  insert into tfr.members (trip_id, name, role, pin_hash)
       values (w.trip_id, v_name, coalesce(p_role, 'edit'),
               case when coalesce(p_pin, '') = '' then null else extensions.crypt(p_pin, extensions.gen_salt('bf', 10)) end);
  return json_build_object('ok', true, 'name', v_name);
end $$;

-- p_pin null/'' clears the PIN: the member sets a new one at their next login. Ends that member's other sessions.
create or replace function public.tfr_pin_reset(p_token text, p_name text, p_pin text) returns json
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.owner_who(p_token);
  if coalesce(p_pin, '') <> '' and not tfr.pin_ok(p_pin) then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  if not exists (select 1 from tfr.members m where m.trip_id = w.trip_id and m.name = p_name) then raise exception 'not_found' using errcode = 'P0001'; end if;
  if p_name = w.name and coalesce(p_pin, '') = '' then raise exception 'bad_pin_format' using errcode = 'P0001'; end if;
  update tfr.members m
     set pin_hash = case when coalesce(p_pin, '') = '' then null else extensions.crypt(p_pin, extensions.gen_salt('bf', 10)) end,
         fail_count = 0, locked_until = null
   where m.trip_id = w.trip_id and m.name = p_name;
  delete from tfr.sessions s where s.trip_id = w.trip_id and s.name = p_name and s.token <> p_token;
  return json_build_object('ok', true);
end $$;

create or replace function public.tfr_trip_settings(p_token text, p_allow_join boolean) returns json
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.owner_who(p_token);
  if p_allow_join is not null then update tfr.trips set allow_join = p_allow_join where id = w.trip_id; end if;
  return json_build_object('join', (select t.allow_join from tfr.trips t where t.id = w.trip_id));
end $$;

-- a new recovery code (the old one stops working); shown once
create or replace function public.tfr_recovery_new(p_token text) returns json
language plpgsql security definer set search_path = '' as $$
declare w record; v_code text := tfr.recovery_code();
begin
  select * into w from tfr.owner_who(p_token);
  update tfr.trips set recovery_hash = extensions.crypt(tfr.norm_code(v_code), extensions.gen_salt('bf', 10)) where id = w.trip_id;
  return json_build_object('recovery', v_code);
end $$;

-- change the trip password (the gate); members stay logged in, unused gates stop working
create or replace function public.tfr_set_pass(p_token text, p_new text) returns void
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.owner_who(p_token);
  if p_new is null or length(p_new) < 4 or length(p_new) > 100 then raise exception 'bad_pass' using errcode = 'P0001'; end if;
  update tfr.trips set edit_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 10)) where id = w.trip_id;
  delete from tfr.gates g where g.trip_id = w.trip_id;
end $$;

-- change a member's role or remove them (p_role null); the owner cannot be changed or removed
create or replace function public.tfr_member_set(p_token text, p_name text, p_role text) returns json
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.owner_who(p_token);
  if p_name = w.name then raise exception 'owner_fixed' using errcode = 'P0001'; end if;
  if not exists (select 1 from tfr.members m where m.trip_id = w.trip_id and m.name = p_name) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if p_role is null then
    delete from tfr.members m where m.trip_id = w.trip_id and m.name = p_name;
    delete from tfr.sessions s where s.trip_id = w.trip_id and s.name = p_name;
    delete from tfr.votes v where v.trip_id = w.trip_id and v.name = p_name;
  elsif p_role in ('edit', 'view') then
    update tfr.members m set role = p_role where m.trip_id = w.trip_id and m.name = p_name;
    update tfr.sessions s set role = p_role where s.trip_id = w.trip_id and s.name = p_name;
    if p_role = 'view' then delete from tfr.votes v where v.trip_id = w.trip_id and v.name = p_name; end if;
  else
    raise exception 'bad_role' using errcode = 'P0001';
  end if;
  return tfr.pub_state(w.trip_id);
end $$;

-- delete the whole trip (owner only; the trip's name must be typed to confirm)
create or replace function public.tfr_delete(p_token text, p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare w record; v_name text;
begin
  select * into w from tfr.owner_who(p_token);
  select d.data ->> 'name' into v_name from tfr.docs d where d.trip_id = w.trip_id and d.coll = 'meta' and d.id = 'trip';
  if p_confirm is null or trim(p_confirm) <> trim(coalesce(v_name, '')) then raise exception 'bad_confirm' using errcode = 'P0001'; end if;
  delete from tfr.trips where id = w.trip_id;
end $$;

-- ---------- grants ----------
revoke all on all functions in schema tfr from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.tfr_gate(text, text)', 'public.tfr_whois(text)', 'public.tfr_pin_login(text, text, text)',
    'public.tfr_pin_join(text, text, text)', 'public.tfr_set_pin(text, text, text)', 'public.tfr_owner_recover(text, text, text)',
    'public.tfr_logout(text)', 'public.tfr_create(text, text, text, jsonb)', 'public.tfr_sync(text, bigint)',
    'public.tfr_member_add(text, text, text, text)', 'public.tfr_pin_reset(text, text, text)', 'public.tfr_trip_settings(text, boolean)',
    'public.tfr_recovery_new(text)', 'public.tfr_set_pass(text, text)', 'public.tfr_member_set(text, text, text)', 'public.tfr_delete(text, text)']
  loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
