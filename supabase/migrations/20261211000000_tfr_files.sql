-- Receipt photos (收據相片): one optional photo per expense.
--   The browser resizes the photo (~1600 px JPEG, ~150 KB) and uploads it with tfr_file_put; the expense doc keeps
--   rcpt = {id, thumb, w, h} (thumb = a tiny data URL for lists). The full photo is read with tfr_file_get.
-- Only members of the trip can read a trip's files; only editors can add or remove them. There is no public RPC for
-- files, and tfr.public_doc never exposes expenses. Deleting a trip deletes its files (on delete cascade).

create table if not exists tfr.files (
  id uuid primary key default gen_random_uuid(),
  trip_id text not null references tfr.trips(id) on delete cascade,
  mime text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  bytes bytea not null,
  size int not null,
  by_name text,
  created_at timestamptz not null default now()
);
create index if not exists files_trip_idx on tfr.files (trip_id);
alter table tfr.files enable row level security;   -- no policies: only the SECURITY DEFINER functions below touch it
revoke all on table tfr.files from public, anon, authenticated;

-- upload one photo; returns its id
create or replace function public.tfr_file_put(p_token text, p_b64 text, p_mime text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare w record; v_bytes bytea; v_id uuid;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  if p_mime is null or p_mime not in ('image/jpeg', 'image/png', 'image/webp') then raise exception 'bad_data' using errcode = 'P0001'; end if;
  if p_b64 is null or length(p_b64) > 830000 then raise exception 'too_large' using errcode = 'P0001'; end if;
  begin
    v_bytes := decode(p_b64, 'base64');
  exception when others then
    raise exception 'bad_data' using errcode = 'P0001';
  end;
  if length(v_bytes) < 100 then raise exception 'bad_data' using errcode = 'P0001'; end if;
  if length(v_bytes) > 600 * 1024 then raise exception 'too_large' using errcode = 'P0001'; end if;
  -- the bytes must really be the image type they claim to be
  if not ((p_mime = 'image/jpeg' and substring(v_bytes from 1 for 3) = '\xffd8ff'::bytea)
       or (p_mime = 'image/png' and substring(v_bytes from 1 for 8) = '\x89504e470d0a1a0a'::bytea)
       or (p_mime = 'image/webp' and substring(v_bytes from 1 for 4) = '\x52494646'::bytea and substring(v_bytes from 9 for 4) = '\x57454250'::bytea)) then
    raise exception 'bad_data' using errcode = 'P0001';
  end if;

  -- drop this trip's photos that no expense points to any more (a day old, so an upload in progress is never caught)
  delete from tfr.files f
   where f.trip_id = w.trip_id and f.created_at < now() - interval '1 day'
     and not exists (select 1 from tfr.docs d
                      where d.trip_id = f.trip_id and d.coll = 'exp' and d.data -> 'rcpt' ->> 'id' = f.id::text);

  if (select count(*) from tfr.files f where f.trip_id = w.trip_id) >= 1000
     or (select coalesce(sum(f.size), 0) from tfr.files f where f.trip_id = w.trip_id) + length(v_bytes) > 150 * 1024 * 1024 then
    raise exception 'files_full' using errcode = 'P0001';
  end if;

  insert into tfr.files (trip_id, mime, bytes, size, by_name)
       values (w.trip_id, p_mime, v_bytes, length(v_bytes), w.name)
    returning id into v_id;
  return v_id;
end $$;

-- read one photo of the caller's trip: {mime, b64}
create or replace function public.tfr_file_get(p_token text, p_id uuid) returns json
language plpgsql security definer set search_path = '' as $$
declare w record; v record;
begin
  select * into w from tfr.who(p_token);
  select f.mime, f.bytes into v from tfr.files f where f.id = p_id and f.trip_id = w.trip_id;
  if v.mime is null then raise exception 'not_found' using errcode = 'P0001'; end if;
  return json_build_object('mime', v.mime, 'b64', translate(encode(v.bytes, 'base64'), E'\n', ''));
end $$;

-- remove one photo of the caller's trip (no error when it is already gone)
create or replace function public.tfr_file_del(p_token text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
  delete from tfr.files f where f.id = p_id and f.trip_id = w.trip_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.tfr_file_put(text, text, text)', 'public.tfr_file_get(text, uuid)', 'public.tfr_file_del(text, uuid)']
  loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
end $$;
