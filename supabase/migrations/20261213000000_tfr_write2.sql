-- 離線使用: a write that never overwrites someone else's newer change.
-- tfr_write2 = tfr_write + p_base: the rev of the copy the change was made on (0 = the item did not exist yet).
-- If the item has changed on the server since then, nothing is written and the current item comes back
-- ({conflict: true, d, r, b, u}); the app merges the two (stop by stop, field by field) and sends again.
-- On success it returns {r: new rev}. p_base null = write without the check (what tfr_write does).
-- tfr_write stays for apps that are still open on an older version; it now runs the same code.

create or replace function public.tfr_write2(p_token text, p_coll text, p_id text, p_data jsonb, p_mode text, p_base bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w record; v_old jsonb; v_new jsonb; v_rev bigint; v_exists boolean; v_cur bigint; v_by text; v_at timestamptz;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if p_coll is null or p_coll not in ('meta', 'day', 'todo', 'pack', 'exp', 'info', 'plist') then raise exception 'bad_path' using errcode = 'P0001'; end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'bad_path' using errcode = 'P0001'; end if;
  if p_mode is null or p_mode not in ('set', 'update', 'delete') then raise exception 'bad_mode' using errcode = 'P0001'; end if;
  if p_mode <> 'delete' and (p_data is null or jsonb_typeof(p_data) <> 'object') then raise exception 'bad_data' using errcode = 'P0001'; end if;
  if p_data is not null and pg_column_size(p_data) > 200000 then raise exception 'too_large' using errcode = 'P0001'; end if;
  if p_coll = 'meta' and p_mode = 'delete' then raise exception 'bad_mode' using errcode = 'P0001'; end if;

  select d.data, true, d.rev, d.by, d.updated_at into v_old, v_exists, v_cur, v_by, v_at from tfr.docs d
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

  -- changed by someone else since the copy this change was made on: send back what is there now
  if p_base is not null and coalesce(v_cur, 0) <> p_base then
    return jsonb_build_object('conflict', true, 'd', v_old, 'r', coalesce(v_cur, 0), 'b', v_by, 'u', v_at);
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
  return jsonb_build_object('r', v_rev);
end $$;

create or replace function public.tfr_write(p_token text, p_coll text, p_id text, p_data jsonb, p_mode text) returns bigint
language plpgsql security definer set search_path = '' as $$
begin
  return (public.tfr_write2(p_token, p_coll, p_id, p_data, p_mode, null) ->> 'r')::bigint;
end $$;

revoke all on function public.tfr_write2(text, text, text, jsonb, text, bigint) from public;
grant execute on function public.tfr_write2(text, text, text, jsonb, text, bigint) to anon, authenticated;
