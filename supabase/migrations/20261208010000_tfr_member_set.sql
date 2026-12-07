-- Edit members can change another member's role or remove them (removal also ends their sessions and vote).
create or replace function public.tfr_member_set(p_token text, p_name text, p_role text) returns json
language plpgsql security definer set search_path = '' as $$
declare w record;
begin
  select * into w from tfr.who(p_token);
  if w.role <> 'edit' then raise exception 'read_only' using errcode = 'P0001'; end if;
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
  if not exists (select 1 from tfr.members m where m.trip_id = w.trip_id and m.role = 'edit') then
    raise exception 'last_editor' using errcode = 'P0001';
  end if;
  return tfr.pub_state(w.trip_id);
end $$;
revoke all on function public.tfr_member_set(text, text, text) from public;
grant execute on function public.tfr_member_set(text, text, text) to anon, authenticated;
