-- 0003 · Row-level security, column grants, real-time authorisation and RPCs.
-- Source: docs/specs/05-backend-schema.md ("Security"), extended with the RPCs
-- the screens need (docs/decisions.md D7–D9).

-- ── Helpers (security definer avoids recursive RLS lookups) ─────────────────

create function is_org_admin(p_org uuid) returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select exists (select 1 from org_members where org_id = p_org and user_id = auth.uid());
$$;

create function current_driver() returns drivers
language sql stable security definer
set search_path = public, extensions
as $$
  select * from drivers where auth_user_id = auth.uid() and active;
$$;

create function can_view_org(p_org uuid) returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select coalesce((select is_public from organisations where id = p_org), false)
      or is_org_admin(p_org)
      or (current_driver()).org_id = p_org;
$$;

create function can_view_route(p_route text) returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select exists (select 1 from routes where id::text = p_route and can_view_org(org_id));
$$;

-- ── Enable RLS everywhere ───────────────────────────────────────────────────

alter table organisations enable row level security;
alter table org_members enable row level security;
alter table stops enable row level security;
alter table routes enable row level security;
alter table route_stops enable row level security;
alter table buses enable row level security;
alter table drivers enable row level security;
alter table driver_credentials enable row level security; -- no policies: service role only
alter table trips enable row level security;
alter table locations enable row level security;
alter table bus_positions enable row level security;
alter table stop_arrivals enable row level security;
alter table push_subscriptions enable row level security; -- no policies: via Edge Functions
alter table alert_deliveries enable row level security;   -- no policies: via Edge Functions

-- organisations
create policy org_read on organisations for select using (can_view_org(id));
create policy org_write on organisations for update using (is_org_admin(id)) with check (is_org_admin(id));

-- org_members
create policy members_read on org_members for select
  using (user_id = auth.uid() or is_org_admin(org_id));

-- routes, stops, buses: public read, admin write
create policy stops_read on stops for select using (can_view_org(org_id));
create policy stops_write on stops for all using (is_org_admin(org_id)) with check (is_org_admin(org_id));
create policy routes_read on routes for select using (can_view_org(org_id));
create policy routes_write on routes for all using (is_org_admin(org_id)) with check (is_org_admin(org_id));
create policy buses_read on buses for select using (can_view_org(org_id));
create policy buses_write on buses for all using (is_org_admin(org_id)) with check (is_org_admin(org_id));

create policy route_stops_read on route_stops for select
  using (exists (select 1 from routes r where r.id = route_id and can_view_org(r.org_id)));
create policy route_stops_write on route_stops for all
  using (exists (select 1 from routes r where r.id = route_id and is_org_admin(r.org_id)))
  with check (exists (select 1 from routes r where r.id = route_id and is_org_admin(r.org_id)));

-- drivers: admins see their org; a driver sees only themself. Writes go
-- through the manage-driver Edge Function. pin_hash is never readable.
create policy drivers_admin on drivers for select using (is_org_admin(org_id));
create policy drivers_self on drivers for select using (auth_user_id = auth.uid());
revoke select, insert, update, delete on drivers from anon, authenticated;
grant select (id, org_id, name, phone, auth_user_id, active, locked_until) on drivers to authenticated;

-- trips
create policy trips_admin_read on trips for select using (is_org_admin(org_id));
create policy trips_driver_read on trips for select using (driver_id = (current_driver()).id);
create policy trips_driver_start on trips for insert with check (
  driver_id = (current_driver()).id
  and org_id = (current_driver()).org_id
  and status = 'live'
  and exists (select 1 from buses b where b.id = bus_id and b.org_id = trips.org_id and b.active)
  and exists (select 1 from routes r where r.id = route_id and r.org_id = trips.org_id and r.active));
create policy trips_driver_end on trips for update
  using (driver_id = (current_driver()).id and status = 'live')
  with check (driver_id = (current_driver()).id and status in ('live', 'ended'));
-- Drivers may only set these columns; admins end trips with force_end_trip().
revoke insert, update, delete on trips from anon, authenticated;
grant insert (org_id, bus_id, driver_id, route_id) on trips to authenticated;
grant update (status) on trips to authenticated;

-- locations: insert-only for the trip's driver
create policy locations_driver_insert on locations for insert with check (
  exists (select 1 from trips t where t.id = trip_id and t.driver_id = (current_driver()).id));
create policy locations_admin_read on locations for select using (is_org_admin(org_id));
revoke update, delete on locations from anon, authenticated;
revoke insert on locations from anon;

-- live positions: anyone who can view the org
create policy positions_read on bus_positions for select using (can_view_org(org_id));
revoke insert, update, delete on bus_positions from anon, authenticated;

-- ETA error metric: admins; drivers see their own trips
create policy arrivals_admin on stop_arrivals for select using (
  exists (select 1 from trips t where t.id = trip_id and is_org_admin(t.org_id)));
create policy arrivals_driver on stop_arrivals for select using (
  exists (select 1 from trips t where t.id = trip_id and t.driver_id = (current_driver()).id));
revoke insert, update, delete on stop_arrivals from anon, authenticated;

revoke all on driver_credentials, push_subscriptions, alert_deliveries from anon, authenticated;

-- ── Real-time: private broadcast channels (docs/decisions.md D1) ────────────
-- Riders may listen to route:{id} for any route they can view. Nobody but the
-- database may send on it, so positions can't be spoofed with the anon key.

create policy riders_receive_route_broadcasts on realtime.messages
  for select to anon, authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and realtime.topic() like 'route:%'
    and can_view_route(substr(realtime.topic(), 7))
  );

-- ── Admin RPCs ──────────────────────────────────────────────────────────────

create function create_organisation(p_name text, p_slug text, p_type org_type)
returns organisations
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  o organisations;
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if exists (select 1 from drivers where auth_user_id = auth.uid()) then
    raise exception 'Driver accounts cannot create organisations' using errcode = '42501';
  end if;
  if exists (select 1 from organisations where slug = p_slug) then
    raise exception 'slug_taken' using errcode = '23505', hint = suggest_slug(p_slug);
  end if;
  insert into organisations (name, slug, type) values (p_name, p_slug, p_type) returning * into o;
  insert into org_members (org_id, user_id, role) values (o.id, auth.uid(), 'owner');
  return o;
end $$;

-- First free slug: base, base-2, base-3 … ("Slug taken: suggest alternatives").
create function suggest_slug(p_base text) returns text
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  base text := left(regexp_replace(lower(p_base), '[^a-z0-9-]+', '-', 'g'), 36);
  candidate text := base;
  n int := 1;
begin
  if char_length(base) < 3 then
    base := base || '-bus';
    candidate := base;
  end if;
  while exists (select 1 from organisations where slug = candidate) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end $$;

-- Add an existing account as an admin ("Invited admin: joins existing org").
create function invite_admin(p_org uuid, p_email text) returns boolean
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  uid uuid;
begin
  if not is_org_admin(p_org) then
    raise exception 'Not an admin of this organisation' using errcode = '42501';
  end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then
    return false;
  end if;
  insert into org_members (org_id, user_id, role) values (p_org, uid, 'admin')
  on conflict do nothing;
  return true;
end $$;

create function list_admins(p_org uuid) returns table (user_id uuid, email text, role member_role)
language sql stable security definer
set search_path = public, extensions
as $$
  select m.user_id, u.email::text, m.role
  from org_members m join auth.users u on u.id = m.user_id
  where m.org_id = p_org and is_org_admin(p_org)
  order by m.created_at;
$$;

create function force_end_trip(p_trip uuid) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  update trips set status = 'force_ended'
  where id = p_trip and status = 'live' and is_org_admin(org_id);
end $$;

-- Create or update a route with its ordered stops in one transaction, so a
-- reorder never trips the unique (route, sequence) index halfway.
-- p_route: {id?, org_id, name, colour, typical_speed_kmh, active,
--           path: [[lat, lng], ...], stops: [{id?, name, lat, lng}, ...]}
create function save_route(p_route jsonb) returns uuid
language plpgsql
set search_path = public, extensions
as $$
declare
  v_org uuid := (p_route->>'org_id')::uuid;
  v_id uuid := nullif(p_route->>'id', '')::uuid;
  v_path geography;
  v_stop jsonb;
  v_stop_id uuid;
  v_seq int := 0;
begin
  if not is_org_admin(v_org) then
    raise exception 'Not an admin of this organisation' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_route->'path', '[]')) < 2 then
    raise exception 'route_no_path' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_route->'stops', '[]')) < 2 then
    raise exception 'route_too_few_stops' using errcode = '22023';
  end if;

  select ST_MakeLine(array_agg(ST_MakePoint((pt->>1)::float8, (pt->>0)::float8) order by ord))::geography
    into v_path
  from jsonb_array_elements(p_route->'path') with ordinality as x(pt, ord);
  v_path := ST_SetSRID(v_path::geometry, 4326)::geography;

  if v_id is null then
    insert into routes (org_id, name, colour, path, typical_speed_kmh, active)
    values (v_org, p_route->>'name', coalesce(p_route->>'colour', '#2563eb'), v_path,
            coalesce((p_route->>'typical_speed_kmh')::numeric, 20),
            coalesce((p_route->>'active')::boolean, true))
    returning id into v_id;
  else
    update routes set
      name = p_route->>'name',
      colour = coalesce(p_route->>'colour', colour),
      path = v_path,
      typical_speed_kmh = coalesce((p_route->>'typical_speed_kmh')::numeric, typical_speed_kmh),
      active = coalesce((p_route->>'active')::boolean, active)
    where id = v_id and org_id = v_org;
    if not found then
      raise exception 'Route not found' using errcode = 'P0002';
    end if;
  end if;

  delete from route_stops where route_id = v_id;

  for v_stop in select * from jsonb_array_elements(p_route->'stops') loop
    v_stop_id := nullif(v_stop->>'id', '')::uuid;
    if v_stop_id is null then
      insert into stops (org_id, name, location)
      values (v_org, v_stop->>'name',
              ST_SetSRID(ST_MakePoint((v_stop->>'lng')::float8, (v_stop->>'lat')::float8), 4326)::geography)
      returning id into v_stop_id;
    else
      update stops set
        name = coalesce(v_stop->>'name', name),
        location = ST_SetSRID(ST_MakePoint((v_stop->>'lng')::float8, (v_stop->>'lat')::float8), 4326)::geography
      where id = v_stop_id and org_id = v_org
        and (name is distinct from coalesce(v_stop->>'name', name)
             or ST_Distance(location, ST_MakePoint((v_stop->>'lng')::float8, (v_stop->>'lat')::float8)::geography) > 0.5);
    end if;
    insert into route_stops (route_id, stop_id, sequence) values (v_id, v_stop_id, v_seq);
    v_seq := v_seq + 1;
  end loop;

  return v_id;
end $$;

-- ── Read RPCs (security invoker: RLS decides what comes back) ───────────────

-- Routes with their line and ordered stops, as plain lat/lng JSON so clients
-- never parse PostGIS binary.
create function get_network(p_org uuid, p_include_inactive boolean default false) returns jsonb
language sql stable
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'routes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'colour', r.colour,
        'typical_speed_kmh', r.typical_speed_kmh, 'active', r.active,
        'length_m', ST_Length(r.path),
        'path', (select jsonb_agg(jsonb_build_array(ST_Y(d.geom), ST_X(d.geom)) order by d.path)
                 from ST_DumpPoints(r.path::geometry) d),
        'stops', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', s.id, 'name', s.name,
            'lat', ST_Y(s.location::geometry), 'lng', ST_X(s.location::geometry),
            'sequence', rs.sequence, 'distance_along_route_m', rs.distance_along_route_m)
            order by rs.sequence)
          from route_stops rs join stops s on s.id = rs.stop_id
          where rs.route_id = r.id), '[]'::jsonb))
        order by r.name)
      from routes r
      where r.org_id = p_org and (r.active or p_include_inactive)), '[]'::jsonb),
    'stops', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name,
        'lat', ST_Y(s.location::geometry), 'lng', ST_X(s.location::geometry)) order by s.name)
      from stops s where s.org_id = p_org), '[]'::jsonb));
$$;

-- Median ETA error for the admin dashboard (PRD success metric).
create function eta_report(p_org uuid, p_days int default 7) returns jsonb
language sql stable
set search_path = public, extensions
as $$
  select jsonb_build_object(
    'n', count(*),
    'median_error_s', percentile_cont(0.5) within group (
      order by abs(extract(epoch from sa.arrived_at - sa.predicted_at))),
    'p90_error_s', percentile_cont(0.9) within group (
      order by abs(extract(epoch from sa.arrived_at - sa.predicted_at))))
  from stop_arrivals sa
  join trips t on t.id = sa.trip_id
  where t.org_id = p_org and is_org_admin(p_org)
    and sa.predicted_at is not null and sa.arrived_at is not null
    and t.started_at > now() - make_interval(days => p_days);
$$;

-- ── Driver RPCs ─────────────────────────────────────────────────────────────

-- Everything the Choose bus + route screen needs, including who is driving a
-- bus that is already live ("Bus already live with another driver: show who").
create function driver_board() returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  d drivers := current_driver();
begin
  if d.id is null then
    raise exception 'Not a driver' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'driver', jsonb_build_object('id', d.id, 'name', d.name, 'org_id', d.org_id),
    'org', (select jsonb_build_object('id', o.id, 'name', o.name, 'slug', o.slug, 'timezone', o.timezone)
            from organisations o where o.id = d.org_id),
    'buses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'label', b.label, 'plate_number', b.plate_number,
        'default_route_id', b.default_route_id,
        'live_trip_id', t.id, 'live_driver_name', dr.name, 'live_is_mine', t.driver_id = d.id)
        order by b.label)
      from buses b
      left join trips t on t.bus_id = b.id and t.status = 'live'
      left join drivers dr on dr.id = t.driver_id
      where b.org_id = d.org_id and b.active), '[]'::jsonb),
    'routes', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'colour', r.colour) order by r.name)
      from routes r where r.org_id = d.org_id and r.active), '[]'::jsonb),
    'live_trip', (
      select jsonb_build_object('id', t.id, 'bus_id', t.bus_id, 'route_id', t.route_id, 'started_at', t.started_at)
      from trips t where t.driver_id = d.id and t.status = 'live'));
end $$;

-- Start a trip, or resume this driver's own live trip on the same bus
-- (the app may have been killed and reopened).
create function start_trip(p_bus uuid, p_route uuid) returns trips
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  d drivers := current_driver();
  existing trips;
  other_driver text;
  bus_label text;
  t trips;
begin
  if d.id is null then
    raise exception 'Not a driver' using errcode = '42501';
  end if;
  select * into existing from trips where driver_id = d.id and status = 'live';
  if found then
    if existing.bus_id = p_bus and existing.route_id = p_route then
      return existing;
    end if;
    update trips set status = 'ended' where id = existing.id;
  end if;
  select dr.name, b.label into other_driver, bus_label
  from trips tr join drivers dr on dr.id = tr.driver_id join buses b on b.id = tr.bus_id
  where tr.bus_id = p_bus and tr.status = 'live';
  if other_driver is not null then
    raise exception 'bus_live' using errcode = '23505',
      detail = jsonb_build_object('bus', bus_label, 'driver', other_driver)::text;
  end if;
  if not exists (select 1 from buses where id = p_bus and org_id = d.org_id and active) then
    raise exception 'Bus not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from routes where id = p_route and org_id = d.org_id and active) then
    raise exception 'Route not found' using errcode = 'P0002';
  end if;
  insert into trips (org_id, bus_id, driver_id, route_id)
  values (d.org_id, p_bus, d.id, p_route)
  returning * into t;
  update buses set default_route_id = p_route where id = p_bus and default_route_id is null;
  return t;
end $$;

create function end_trip(p_trip uuid) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  update trips set status = 'ended'
  where id = p_trip and status = 'live' and driver_id = (current_driver()).id;
end $$;

-- Trip summary screen: duration, distance, stops passed, tracking gaps.
create function trip_summary(p_trip uuid) returns jsonb
language plpgsql stable security definer
set search_path = public, extensions
as $$
declare
  t trips;
begin
  select * into t from trips where id = p_trip;
  if not found or not (t.driver_id = (current_driver()).id or is_org_admin(t.org_id)) then
    raise exception 'Trip not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'id', t.id,
    'status', t.status,
    'started_at', t.started_at,
    'ended_at', t.ended_at,
    'duration_s', extract(epoch from coalesce(t.ended_at, now()) - t.started_at),
    'distance_m', t.distance_m,
    'stops_passed', (select count(*) from stop_arrivals where trip_id = t.id and arrived_at is not null),
    'gaps', (
      select count(*) from (
        select recorded_at - lag(recorded_at) over (order by recorded_at) as gap
        from locations where trip_id = t.id) g
      where g.gap > interval '60 seconds'));
end $$;

-- ── Service-role-only functions (called by Edge Functions) ──────────────────

-- driver-login: PIN check with lockout (5 failures → 10 min), atomically.
create function driver_login_check(p_phone text, p_pin text) returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  d drivers;
  email text;
  pw text;
begin
  select * into d from drivers where phone = p_phone for update;
  if not found or not d.active then
    return jsonb_build_object('status', 'not_registered');
  end if;
  if d.locked_until is not null and d.locked_until > now() then
    return jsonb_build_object('status', 'locked', 'until', d.locked_until);
  end if;
  if d.pin_hash = crypt(p_pin, d.pin_hash) then
    update drivers set failed_attempts = 0, locked_until = null where id = d.id;
    select u.email into email from auth.users u where u.id = d.auth_user_id;
    select c.auth_password into pw from driver_credentials c where c.driver_id = d.id;
    return jsonb_build_object(
      'status', 'ok', 'email', email, 'password', pw,
      'driver', jsonb_build_object('id', d.id, 'name', d.name, 'org_id', d.org_id));
  end if;
  if d.failed_attempts + 1 >= 5 then
    update drivers set failed_attempts = 0, locked_until = now() + interval '10 minutes' where id = d.id;
    return jsonb_build_object('status', 'locked', 'until', now() + interval '10 minutes');
  end if;
  update drivers set failed_attempts = d.failed_attempts + 1 where id = d.id;
  return jsonb_build_object('status', 'wrong_pin', 'tries_left', 5 - (d.failed_attempts + 1));
end $$;

create function driver_set_pin(p_driver uuid, p_pin text) returns void
language sql security definer
set search_path = public, extensions
as $$
  update drivers
  set pin_hash = crypt(p_pin, gen_salt('bf', 8)), failed_attempts = 0, locked_until = null
  where id = p_driver;
$$;

create function hash_pin(p_pin text) returns text
language sql volatile
set search_path = public, extensions
as $$ select crypt(p_pin, gen_salt('bf', 8)); $$;

-- send-alerts: which pushes are due right now.
--  arrival: ETA ≤ the rider's lead time, once per subscription per trip
--  delay:   after an arrival alert, the bus hasn't updated for 3+ min and
--           hasn't reached the stop, once per subscription per trip
create function alerts_due() returns table (
  subscription_id uuid, trip_id uuid, kind alert_kind,
  endpoint text, p256dh text, auth text,
  org_slug text, route_id uuid, stop_id uuid, bus_id uuid,
  bus_label text, stop_name text, minutes int)
language sql stable security definer
set search_path = public, extensions
as $$
  with live as (
    select bl.*, e.eta_s, s.id as sub_id, s.endpoint, s.p256dh, s.auth, s.lead_min, s.stop_id as sub_stop
    from push_subscriptions s
    join bus_live bl on bl.route_id = s.route_id
    cross join lateral (select eta_seconds(bl.trip_id, s.stop_id) as eta_s) e
    where s.active
  )
  select l.sub_id, l.trip_id, 'arrival'::alert_kind, l.endpoint, l.p256dh, l.auth,
         o.slug, l.route_id, l.sub_stop, l.bus_id, l.label, st.name,
         greatest(1, ceil(l.eta_s / 60))::int
  from live l
  join organisations o on o.id = l.org_id
  join stops st on st.id = l.sub_stop
  where l.status = 'live' and not l.off_route
    and l.eta_s is not null and l.eta_s <= l.lead_min * 60
    and not exists (select 1 from alert_deliveries ad
                    where ad.subscription_id = l.sub_id and ad.trip_id = l.trip_id and ad.kind = 'arrival')
  union all
  select l.sub_id, l.trip_id, 'delay'::alert_kind, l.endpoint, l.p256dh, l.auth,
         o.slug, l.route_id, l.sub_stop, l.bus_id, l.label, st.name,
         floor(extract(epoch from now() - l.updated_at) / 60)::int
  from live l
  join organisations o on o.id = l.org_id
  join stops st on st.id = l.sub_stop
  where l.updated_at < now() - interval '3 minutes'
    and exists (select 1 from alert_deliveries ad
                where ad.subscription_id = l.sub_id and ad.trip_id = l.trip_id and ad.kind = 'arrival')
    and not exists (select 1 from alert_deliveries ad
                    where ad.subscription_id = l.sub_id and ad.trip_id = l.trip_id and ad.kind = 'delay')
    and not exists (select 1 from stop_arrivals sa
                    where sa.trip_id = l.trip_id and sa.stop_id = l.sub_stop and sa.arrived_at is not null);
$$;

-- Auto-end: 20 min stationary at the last stop, or no update for 2 hours
-- (including trips that never sent a single point).
create function auto_end_trips() returns int
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  n int;
begin
  update trips t set status = 'auto_ended'
  where t.status = 'live'
    and t.started_at < now() - interval '20 minutes'
    and exists (
      select 1
      from trips t2
      left join bus_positions bp on bp.trip_id = t2.id
      where t2.id = t.id
        and (
          coalesce(bp.updated_at, t2.started_at) < now() - interval '2 hours'
          or (
            bp.trip_id is not null
            and bp.progress_m >= (select max(distance_along_route_m) from route_stops
                                  where route_id = t2.route_id) - 50
            and (
              bp.updated_at < now() - interval '20 minutes'
              or (
                exists (select 1 from locations l
                        where l.trip_id = t2.id and l.recorded_at <= bp.recorded_at - interval '20 minutes')
                and not exists (
                  select 1 from locations l
                  where l.trip_id = t2.id
                    and l.recorded_at > bp.recorded_at - interval '20 minutes'
                    and ST_Distance(ST_MakePoint(l.lng, l.lat)::geography,
                                    ST_MakePoint(bp.lng, bp.lat)::geography) > 50))))));
  get diagnostics n = row_count;
  return n;
end $$;

-- ── Function permissions ────────────────────────────────────────────────────
-- Postgres lets everyone execute new functions by default; lock down the ones
-- that bypass RLS or write data.

revoke execute on function
  apply_point(locations),
  driver_login_check(text, text),
  driver_set_pin(uuid, text),
  hash_pin(text),
  alerts_due(),
  auto_end_trips()
from public, anon, authenticated;

grant execute on function
  driver_login_check(text, text),
  driver_set_pin(uuid, text),
  hash_pin(text),
  alerts_due(),
  auto_end_trips()
to service_role;

revoke execute on function
  create_organisation(text, text, org_type),
  invite_admin(uuid, text),
  list_admins(uuid),
  force_end_trip(uuid),
  save_route(jsonb),
  driver_board(),
  start_trip(uuid, uuid),
  end_trip(uuid),
  trip_summary(uuid),
  eta_report(uuid, int)
from public, anon;
