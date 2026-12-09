-- 預訂 (bookings): a new collection `book`, one doc per booking, open to every member like info / exp.
--   {type, name, ref:{d: day id, s: stop id | 'stay' | 'from'}, status, no, url, who, files:[{id, name, mime, size, thumb}],
--    amt, ccy, pay: 'paid'|'later'|'none', payer, exp: '<exp id>', note, ...}
-- Confirmations (確認信) are kept in tfr.files like receipt photos; tfr_file_put now also takes PDFs (up to 5 MB).
-- Photos stay at most 600 KB. The clean-up in tfr_file_put keeps receipts (exp.rcpt.id) and confirmations (book.files[].id).

alter table tfr.files drop constraint if exists files_mime_check;
alter table tfr.files add constraint files_mime_check check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf'));

create or replace function public.tfr_write2(p_token text, p_coll text, p_id text, p_data jsonb, p_mode text, p_base bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w record; v_old jsonb; v_new jsonb; v_rev bigint; v_exists boolean; v_cur bigint; v_by text; v_at timestamptz;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if p_coll is null or p_coll not in ('meta', 'day', 'todo', 'pack', 'exp', 'info', 'plist', 'book') then raise exception 'bad_path' using errcode = 'P0001'; end if;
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

-- upload one photo (≤ 600 KB) or PDF (≤ 5 MB); returns its id
create or replace function public.tfr_file_put(p_token text, p_b64 text, p_mime text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare w record; v_bytes bytea; v_id uuid; v_pdf boolean;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if p_mime is null or p_mime not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf') then raise exception 'bad_data' using errcode = 'P0001'; end if;
  v_pdf := p_mime = 'application/pdf';
  if p_b64 is null or length(p_b64) > (case when v_pdf then 7000000 else 830000 end) then raise exception 'too_large' using errcode = 'P0001'; end if;
  begin
    v_bytes := decode(p_b64, 'base64');
  exception when others then
    raise exception 'bad_data' using errcode = 'P0001';
  end;
  if length(v_bytes) < 100 then raise exception 'bad_data' using errcode = 'P0001'; end if;
  if length(v_bytes) > (case when v_pdf then 5 * 1024 * 1024 else 600 * 1024 end) then raise exception 'too_large' using errcode = 'P0001'; end if;
  -- the bytes must really be the type they claim to be
  if not ((p_mime = 'image/jpeg' and substring(v_bytes from 1 for 3) = '\xffd8ff'::bytea)
       or (p_mime = 'image/png' and substring(v_bytes from 1 for 8) = '\x89504e470d0a1a0a'::bytea)
       or (p_mime = 'image/webp' and substring(v_bytes from 1 for 4) = '\x52494646'::bytea and substring(v_bytes from 9 for 4) = '\x57454250'::bytea)
       or (v_pdf and substring(v_bytes from 1 for 5) = '\x255044462d'::bytea)) then
    raise exception 'bad_data' using errcode = 'P0001';
  end if;

  -- drop this trip's files that no expense or booking points to any more (a day old, so an upload in progress is never caught)
  delete from tfr.files f
   where f.trip_id = w.trip_id and f.created_at < now() - interval '1 day'
     and not exists (select 1 from tfr.docs d
                      where d.trip_id = f.trip_id and d.coll = 'exp' and d.data -> 'rcpt' ->> 'id' = f.id::text)
     and not exists (select 1 from tfr.docs d
                      where d.trip_id = f.trip_id and d.coll = 'book' and jsonb_typeof(d.data -> 'files') = 'array'
                        and d.data -> 'files' @> jsonb_build_array(jsonb_build_object('id', f.id::text)));

  if (select count(*) from tfr.files f where f.trip_id = w.trip_id) >= 1000
     or (select coalesce(sum(f.size), 0) from tfr.files f where f.trip_id = w.trip_id) + length(v_bytes) > 150 * 1024 * 1024 then
    raise exception 'files_full' using errcode = 'P0001';
  end if;

  insert into tfr.files (trip_id, mime, bytes, size, by_name)
       values (w.trip_id, p_mime, v_bytes, length(v_bytes), w.name)
    returning id into v_id;
  return v_id;
end $$;

revoke all on function public.tfr_write2(text, text, text, jsonb, text, bigint) from public;
grant execute on function public.tfr_write2(text, text, text, jsonb, text, bigint) to anon, authenticated;
revoke all on function public.tfr_file_put(text, text, text) from public;
grant execute on function public.tfr_file_put(text, text, text) to anon, authenticated;
