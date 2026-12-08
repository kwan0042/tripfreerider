-- Shared packing/todo lists (e.g. 「家庭」 for a family or a couple inside a bigger trip).
--   plist/<id> = {name, members: [names]}                    the list itself
--   pack|todo item with scope 's' = {..., list: <id>, members: [names]}   (members copied from the list; the client
--   rewrites the items when the list's members change)
-- Only members see a shared list's name and its items; everyone else gets {members, hidden} / {scope, list, members, done, hidden}
-- (progress only, like personal items). Only members can change or delete a shared list or its items, and a writer must
-- list themselves as a member.

create or replace function tfr.view_doc(p_coll text, p_data jsonb, p_me text) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when p_data is not null and p_coll in ('todo', 'pack') and p_data ->> 'scope' = 'p'
         and coalesce(p_data ->> 'owner', '') <> p_me
      then jsonb_build_object('scope', 'p', 'owner', p_data ->> 'owner', 'done', coalesce(p_data -> 'done', 'false'::jsonb), 'hidden', true)
    when p_data is not null and p_coll in ('todo', 'pack') and p_data ->> 'scope' = 's'
         and not (jsonb_typeof(p_data -> 'members') = 'array' and (p_data -> 'members') ? p_me)
      then jsonb_build_object('scope', 's', 'list', p_data ->> 'list', 'members', coalesce(p_data -> 'members', '[]'::jsonb),
                              'done', coalesce(p_data -> 'done', 'false'::jsonb), 'hidden', true)
    when p_data is not null and p_coll = 'plist'
         and not (jsonb_typeof(p_data -> 'members') = 'array' and (p_data -> 'members') ? p_me)
      then jsonb_build_object('members', coalesce(p_data -> 'members', '[]'::jsonb), 'hidden', true)
    else p_data end
$$;

create or replace function tfr.is_member_of(p_data jsonb, p_me text) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p_data -> 'members') = 'array' and (p_data -> 'members') ? p_me
$$;

create or replace function public.tfr_write(p_token text, p_coll text, p_id text, p_data jsonb, p_mode text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare w record; v_old jsonb; v_new jsonb; v_rev bigint; v_exists boolean;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if p_coll is null or p_coll not in ('meta', 'day', 'todo', 'pack', 'exp', 'info', 'plist') then raise exception 'bad_path' using errcode = 'P0001'; end if;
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
  -- shared lists and their items: members only
  if v_old is not null and (p_coll = 'plist' or (p_coll in ('todo', 'pack') and v_old ->> 'scope' = 's'))
     and not tfr.is_member_of(v_old, w.name) then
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
  -- a shared list / shared item must name its writer as a member (so nobody can hide data from themselves or others)
  if v_new is not null and (p_coll = 'plist' or (p_coll in ('todo', 'pack') and v_new ->> 'scope' = 's'))
     and not tfr.is_member_of(v_new, w.name) then
    raise exception 'not_member' using errcode = 'P0001';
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

revoke all on function tfr.is_member_of(jsonb, text) from public, anon, authenticated;
