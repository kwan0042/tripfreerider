-- 每人自選顏色: each member picks an avatar colour (everyone in the trip sees it) and an icon theme
-- (only changes that member's own screens). Both live on the member row, so they follow the member to other devices.
-- Only the 12 palette colours are accepted (red is left out: it means 須預約 / warnings).

alter table tfr.members add column if not exists color text;
alter table tfr.members add column if not exists theme jsonb;

create or replace function tfr.color_ok(c text) returns boolean
language sql immutable set search_path = '' as $$
  select c is null or c in ('#1D6FB0', '#0E6F8E', '#0F7C78', '#2F7D4F', '#5E6E14', '#9A6A00',
                            '#B4530A', '#8A5A2B', '#B3306B', '#6B4FA0', '#4250A8', '#59646D')
$$;

-- p_color: one of the palette colours, or null / '' for the automatic colour
-- p_theme: null (default 繽紛) or {mode: 'fun' | 'mono' | 'custom', mono?: colour, custom?: {section: colour}}
create or replace function public.tfr_member_style(p_token text, p_color text, p_theme jsonb)
returns json language plpgsql security definer set search_path = '' as $$
declare w record; v_mode text; r record;
begin
  select * into w from tfr.who(p_token);
  if p_color = '' then p_color := null; end if;
  if not tfr.color_ok(p_color) then raise exception 'bad_data' using errcode = 'P0001'; end if;
  if p_theme is not null and jsonb_typeof(p_theme) = 'null' then p_theme := null; end if;
  if p_theme is not null then
    if jsonb_typeof(p_theme) <> 'object' or length(p_theme::text) > 800 then raise exception 'bad_data' using errcode = 'P0001'; end if;
    v_mode := p_theme ->> 'mode';
    if v_mode is null or v_mode not in ('fun', 'mono', 'custom') then raise exception 'bad_data' using errcode = 'P0001'; end if;
    if p_theme ? 'mono' and (jsonb_typeof(p_theme -> 'mono') <> 'string' or not tfr.color_ok(p_theme ->> 'mono')) then
      raise exception 'bad_data' using errcode = 'P0001';
    end if;
    if p_theme ? 'custom' then
      if jsonb_typeof(p_theme -> 'custom') <> 'object' then raise exception 'bad_data' using errcode = 'P0001'; end if;
      for r in select e.key, e.value from jsonb_each(p_theme -> 'custom') e loop
        if r.key not in ('overview', 'itinerary', 'calendar', 'map', 'checklist', 'packing', 'budget', 'info', 'members')
           or jsonb_typeof(r.value) <> 'string' or not tfr.color_ok(r.value #>> '{}') then
          raise exception 'bad_data' using errcode = 'P0001';
        end if;
      end loop;
    end if;
    p_theme := jsonb_strip_nulls(jsonb_build_object('mode', v_mode, 'mono', p_theme -> 'mono', 'custom', p_theme -> 'custom'));
  end if;
  update tfr.members m set color = p_color, theme = p_theme where m.trip_id = w.trip_id and m.name = w.name;
  return json_build_object('ok', true);
end $$;
revoke all on function public.tfr_member_style(text, text, jsonb) from public;
grant execute on function public.tfr_member_style(text, text, jsonb) to anon, authenticated;

-- sync: every member's colour; the caller's own icon theme
create or replace function public.tfr_sync(p_token text, p_since bigint)
returns json language plpgsql security definer set search_path = '' as $$
declare w record; v_docs json; v_rev bigint; v_members json; v_owner text; v_join boolean; v_theme jsonb;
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
                                             'locked', coalesce(m.locked_until > now(), false), 'color', m.color) order by m.joined_at), '[]'::json)
    into v_members from tfr.members m where m.trip_id = w.trip_id;
  select m.theme into v_theme from tfr.members m where m.trip_id = w.trip_id and m.name = w.name;
  return json_build_object('rev', v_rev, 'trip', w.trip_id, 'name', w.name, 'role', w.role, 'owner', v_owner, 'join', v_join,
                           'docs', v_docs, 'members', v_members, 'pub', tfr.pub_state(w.trip_id), 'theme', v_theme);
end $$;

-- 「你是誰？」 shows the chosen avatar colours too
create or replace function tfr.whois(p_trip text, p_gate text)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object('ok', true, 'trip', t.id, 'gate', p_gate, 'owner', t.owner, 'join', t.allow_join,
    'members', coalesce((select json_agg(json_build_object('name', m.name, 'pin', m.pin_hash is not null, 'color', m.color) order by m.joined_at)
                           from tfr.members m where m.trip_id = t.id), '[]'::json))
  from tfr.trips t where t.id = p_trip
$$;
