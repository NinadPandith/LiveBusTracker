-- 0002 · Triggers, live position, stop arrivals, broadcast, views, ETA.
-- Source: docs/specs/05-backend-schema.md ("Triggers, views and real-time
-- broadcast"). Changes from the doc are explained in docs/decisions.md:
--   D2 batch uploads: filter against the previous point; apply once per trip
--   D3 phone clock offset
--   D4 progress is searched near the last progress (out-and-back routes)
--   D5 speed from distance travelled, not the phone's speed field
--   D6 arrivals only for stops passed between two points; predictions for all stops
--   D1 broadcasts go to private channels

-- ── 1. Stop distance along route ────────────────────────────────────────────

create function set_stop_distance() returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  r routes;
begin
  select * into r from routes where id = new.route_id;
  new.distance_along_route_m :=
    ST_LineLocatePoint(r.path::geometry,
      (select location::geometry from stops where id = new.stop_id))
    * ST_Length(r.path);
  return new;
end $$;

create trigger route_stops_distance before insert or update on route_stops
for each row execute function set_stop_distance();

create function refresh_stop_distances() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  update route_stops set sequence = sequence where route_id = new.id; -- re-fires trigger above
  return null;
end $$;

create trigger routes_path_changed after update of path on routes
for each row execute function refresh_stop_distances();

-- Moving a stop changes its distance on every route that uses it.
create function refresh_stop_on_move() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  update route_stops set sequence = sequence where stop_id = new.id;
  return null;
end $$;

create trigger stops_moved after update of location on stops
for each row execute function refresh_stop_on_move();

-- ── 2. Drop bad GPS points (before insert, per row) ─────────────────────────
-- Rows earlier in the same INSERT are visible here, so a batch from the
-- offline queue is checked point-to-point, in order.

create function filter_location() returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  t trips;
  prev record;
  secs double precision;
  dist double precision;
  lag_s double precision;
begin
  if new.accuracy_m is not null and new.accuracy_m > 50 then -- MAX_ACCURACY_M
    return null;
  end if;

  select * into t from trips where id = new.trip_id;
  if not found then
    return null;
  end if;

  new.received_at := now();
  -- A phone clock more than a day out is broken; don't trust anything it says.
  if abs(extract(epoch from new.received_at - new.recorded_at)) > 86400 then
    return null;
  end if;

  -- Same point uploaded twice (retry after a timeout): keep the first.
  if exists (select 1 from locations where trip_id = new.trip_id and recorded_at = new.recorded_at) then
    return null;
  end if;

  select lat, lng, recorded_at into prev
  from locations
  where trip_id = new.trip_id and recorded_at < new.recorded_at
  order by recorded_at desc
  limit 1;

  if found then
    secs := extract(epoch from new.recorded_at - prev.recorded_at);
    dist := ST_Distance(ST_MakePoint(new.lng, new.lat)::geography,
                        ST_MakePoint(prev.lng, prev.lat)::geography);
    if secs > 0 and dist / secs > 33.3 then -- MAX_SPEED_KMH (120 km/h)
      return null;
    end if;
  end if;

  -- Track the phone's clock offset: the smallest lag seen is network delay
  -- plus clock error, so recorded_at + offset ≈ server time of the point.
  lag_s := extract(epoch from new.received_at - new.recorded_at);
  if t.clock_offset_s is null or lag_s < t.clock_offset_s then
    update trips set clock_offset_s = lag_s where id = t.id;
  end if;

  new.org_id := t.org_id;
  return new;
end $$;

create trigger locations_filter before insert on locations
for each row execute function filter_location();

-- ── 3. Live position, stop arrivals, predictions, broadcast ─────────────────

-- Distance along the route for a point, searched near the previous progress
-- so a bus on the way back along the same road isn't snapped to the way out.
create function route_progress(
  p_path extensions.geography,
  p_pt extensions.geography,
  p_prev_progress numeric,
  p_elapsed_s double precision
) returns numeric
language plpgsql immutable
set search_path = public, extensions
as $$
declare
  len double precision := ST_Length(p_path);
  g geometry := p_path::geometry;
  pt geometry := p_pt::geometry;
  lo double precision;
  hi double precision;
  frac double precision;
  half geometry;
begin
  if len = 0 then
    return 0;
  end if;

  if p_prev_progress is null then
    -- First point of a trip: prefer the first half of the route when the point
    -- is about as close to it as to the whole line (loop and out-and-back routes
    -- start where they end).
    half := ST_LineSubstring(g, 0, 0.5);
    if ST_Distance(half::geography, p_pt) <= ST_Distance(p_path, p_pt) + 50 then
      return (ST_LineLocatePoint(half, pt) * 0.5 * len)::numeric;
    end if;
    return (ST_LineLocatePoint(g, pt) * len)::numeric;
  end if;

  -- Window: a little behind the last progress, up to the furthest the bus
  -- could have driven at 120 km/h (plus slack).
  lo := greatest(p_prev_progress - 50, 0) / len;
  hi := least(p_prev_progress + greatest(p_elapsed_s, 0) * 33.3 + 300, len) / len;
  if hi - lo < 1e-9 then
    return p_prev_progress;
  end if;
  frac := lo + ST_LineLocatePoint(ST_LineSubstring(g, lo, hi), pt) * (hi - lo);
  -- Progress never goes backwards within a trip.
  return greatest((frac * len)::numeric, p_prev_progress);
end $$;

-- Apply the newest point of one trip. Called once per trip per INSERT.
create function apply_point(p_loc locations) returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  t trips;
  r routes;
  prev bus_positions;
  has_prev boolean;
  pt geography;
  prog numeric;
  off double precision;
  spd real;
  span_s double precision;
  path_m double precision;
  seen_at timestamptz;
  off_since timestamptz;
  speed_eta double precision;
  from_prog numeric;
  from_time timestamptz;
begin
  select * into t from trips where id = p_loc.trip_id;
  if not found or t.status <> 'live' then
    return; -- late points of an ended trip: history only
  end if;

  select * into prev from bus_positions where trip_id = t.id;
  has_prev := found;
  if has_prev and p_loc.recorded_at <= prev.recorded_at then
    return; -- late offline point: history only, the marker never moves backwards
  end if;

  select * into r from routes where id = t.route_id;
  pt := ST_MakePoint(p_loc.lng, p_loc.lat)::geography;
  prog := route_progress(
    r.path, pt,
    case when has_prev then prev.progress_m end,
    case when has_prev then extract(epoch from p_loc.recorded_at - prev.recorded_at) end);
  off := ST_Distance(r.path, pt);
  seen_at := least(p_loc.recorded_at + make_interval(secs => coalesce(t.clock_offset_s, 0)), now());

  -- Speed over the last 2 minutes from distance actually travelled.
  select extract(epoch from max(recorded_at) - min(recorded_at)),
         ST_Length(ST_MakeLine(ST_MakePoint(lng, lat)::geometry order by recorded_at)::geography)
    into span_s, path_m
  from locations
  where trip_id = t.id
    and recorded_at > p_loc.recorded_at - interval '2 minutes'
    and recorded_at <= p_loc.recorded_at;
  if span_s >= 20 then
    spd := (path_m / span_s)::real;
  else
    select coalesce(avg(speed_mps), 0)::real into spd
    from locations
    where trip_id = t.id and speed_mps >= 0
      and recorded_at > p_loc.recorded_at - interval '2 minutes';
  end if;

  off_since := case when off > 200 then -- OFF_ROUTE_DISTANCE_M
    coalesce(case when has_prev then prev.off_route_since end, seen_at) end;

  insert into bus_positions as bp
    (trip_id, org_id, route_id, bus_id, lat, lng, heading, progress_m, speed_avg_mps,
     off_route_since, recorded_at, updated_at)
  values
    (t.id, t.org_id, t.route_id, t.bus_id, p_loc.lat, p_loc.lng, p_loc.heading, prog, spd,
     off_since, p_loc.recorded_at, seen_at)
  on conflict (trip_id) do update set
    lat = excluded.lat, lng = excluded.lng, heading = excluded.heading,
    progress_m = excluded.progress_m, speed_avg_mps = excluded.speed_avg_mps,
    off_route_since = excluded.off_route_since,
    recorded_at = excluded.recorded_at, updated_at = excluded.updated_at;

  if off <= 200 then
    -- Arrivals: stops passed since the previous live position (or since the
    -- trip's first point), ARRIVAL_RADIUS_M = 30. A batch from the offline
    -- queue can pass several stops at once, so each arrival is timed by the
    -- point closest to that stop rather than by the newest point.
    if has_prev then
      from_prog := prev.progress_m;
      from_time := prev.recorded_at;
    else
      select route_progress(r.path, ST_MakePoint(l.lng, l.lat)::geography, null, null), l.recorded_at
        into from_prog, from_time
      from locations l where l.trip_id = t.id order by l.recorded_at limit 1;
      from_prog := least(coalesce(from_prog, prog), prog);
    end if;

    insert into stop_arrivals (trip_id, stop_id, arrived_at)
    select t.id, rs.stop_id,
           least((select l.recorded_at + make_interval(secs => coalesce(t.clock_offset_s, 0))
                  from locations l
                  where l.trip_id = t.id and l.recorded_at >= from_time and l.recorded_at <= p_loc.recorded_at
                  order by ST_Distance(ST_MakePoint(l.lng, l.lat)::geography, s.location)
                  limit 1), now())
    from route_stops rs
    join stops s on s.id = rs.stop_id
    where rs.route_id = t.route_id
      and rs.distance_along_route_m <= prog + 30
      and rs.distance_along_route_m >= from_prog - 30
    on conflict (trip_id, stop_id) do update
      set arrived_at = coalesce(stop_arrivals.arrived_at, excluded.arrived_at);

    -- Predictions: the first ETA made when a stop is 10 min or less away, for
    -- every stop ahead (PRD success metric: ETA error).
    speed_eta := case when spd * 3.6 < 10 then r.typical_speed_kmh / 3.6 else spd end;
    insert into stop_arrivals (trip_id, stop_id, predicted_at, predicted_made_at)
    select t.id, rs.stop_id,
           seen_at + make_interval(secs => (rs.distance_along_route_m - prog) / speed_eta),
           seen_at
    from route_stops rs
    where rs.route_id = t.route_id
      and rs.distance_along_route_m > prog + 30
      and (rs.distance_along_route_m - prog) / speed_eta <= 600
    on conflict (trip_id, stop_id) do update
      set predicted_at = coalesce(stop_arrivals.predicted_at, excluded.predicted_at),
          predicted_made_at = coalesce(stop_arrivals.predicted_made_at, excluded.predicted_made_at)
      where stop_arrivals.arrived_at is null;
  end if;

  perform realtime.send(
    jsonb_build_object(
      'trip_id', t.id, 'bus_id', t.bus_id, 'route_id', t.route_id,
      'lat', p_loc.lat, 'lng', p_loc.lng, 'heading', p_loc.heading,
      'progress_m', prog, 'speed_avg_mps', spd,
      'off_route_since', off_since, 'updated_at', seen_at),
    'position', 'route:' || t.route_id, true);
end $$;

-- Statement-level so a 100-point batch costs one update and one broadcast
-- per trip, not 100.
create function apply_locations() returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  loc locations;
begin
  for loc in
    select distinct on (trip_id) *
    from new_rows
    order by trip_id, recorded_at desc
  loop
    perform apply_point(loc);
  end loop;
  return null;
end $$;

create trigger locations_apply after insert on locations
referencing new table as new_rows
for each statement execute function apply_locations();

-- ── 4. Closing a trip ───────────────────────────────────────────────────────

create function close_trip() returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if old.status = 'live' and new.status <> 'live' then
    new.ended_at := coalesce(new.ended_at, now());
    new.distance_m := coalesce((
      select ST_Length(ST_MakeLine(ST_MakePoint(lng, lat)::geometry order by recorded_at)::geography)
      from locations where trip_id = new.id), 0);
    delete from bus_positions where trip_id = new.id;
    perform realtime.send(
      jsonb_build_object('trip_id', new.id, 'bus_id', new.bus_id, 'status', new.status),
      'trip_ended', 'route:' || new.route_id, true);
  elsif old.status <> 'live' and new.status = 'live' then
    raise exception 'An ended trip cannot be restarted. Start a new trip.';
  end if;
  return new;
end $$;

create trigger trips_close before update on trips
for each row execute function close_trip();

-- Deactivating a bus mid-trip ends the trip first (App Flow, Buses + drivers).
create function end_trips_of_inactive_bus() returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if old.active and not new.active then
    update trips set status = 'force_ended' where bus_id = new.id and status = 'live';
  end if;
  return new;
end $$;

create trigger buses_deactivated after update of active on buses
for each row execute function end_trips_of_inactive_bus();

create function end_trips_of_inactive_driver() returns trigger
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if old.active and not new.active then
    update trips set status = 'force_ended' where driver_id = new.id and status = 'live';
  end if;
  return new;
end $$;

create trigger drivers_deactivated after update of active on drivers
for each row execute function end_trips_of_inactive_driver();

-- ── 5. Rider view ───────────────────────────────────────────────────────────

create view bus_live with (security_invoker = true) as
select bp.trip_id, bp.org_id, bp.route_id, bp.bus_id,
       b.label, r.name as route_name, r.colour,
       bp.lat, bp.lng, bp.heading, bp.progress_m, bp.speed_avg_mps, r.typical_speed_kmh,
       (bp.off_route_since < now() - interval '2 minutes') is true as off_route, -- OFF_ROUTE_AFTER_S
       bp.off_route_since,
       bp.updated_at,
       case when bp.updated_at > now() - interval '60 seconds' then 'live'   -- DELAYED_AFTER_S
            when bp.updated_at > now() - interval '5 minutes' then 'delayed' -- OFFLINE_AFTER_S
            else 'offline' end as status
from bus_positions bp
join buses b on b.id = bp.bus_id
join routes r on r.id = bp.route_id;

-- Admin view: adds the driver. RLS on trips/drivers limits it to org admins.
create view fleet_live with (security_invoker = true) as
select bl.*, t.driver_id, d.name as driver_name, d.phone as driver_phone, t.started_at
from bus_live bl
join trips t on t.id = bl.trip_id
join drivers d on d.id = t.driver_id;

-- ── 6. ETA (same maths as packages/shared/src/eta.ts) ───────────────────────

create function eta_seconds(p_trip uuid, p_stop uuid) returns numeric
language sql stable
set search_path = public, extensions
as $$
  select case
    when rs.distance_along_route_m < bl.progress_m then null -- passed
    else (rs.distance_along_route_m - bl.progress_m) /
      case when bl.speed_avg_mps * 3.6 < 10                   -- ETA_MIN_SPEED_KMH
           then bl.typical_speed_kmh / 3.6 else bl.speed_avg_mps end
  end
  from bus_live bl
  join route_stops rs on rs.route_id = bl.route_id and rs.stop_id = p_stop
  where bl.trip_id = p_trip and not bl.off_route;
$$;
