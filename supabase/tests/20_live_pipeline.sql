-- Phase 1 "done when": inserting locations updates bus_live, marks
-- stop_arrivals, broadcasts once per batch, and bad GPS is dropped.
\set ON_ERROR_STOP 1
\set org '0e000000-0000-4000-8000-000000000001'
\set route1 '70000000-0000-4000-8000-000000000001'
\set route2 '70000000-0000-4000-8000-000000000002'
\set bus1 'b0000000-0000-4000-8000-000000000001'
\set bus2 'b0000000-0000-4000-8000-000000000002'
\set ravi 'a0000000-0000-4000-8000-0000000000d1'
\set asha 'a0000000-0000-4000-8000-0000000000d2'

-- Stop distances are filled by trigger and increase along route 1.
select tests.ok(
  (select bool_and(distance_along_route_m is not null) from route_stops),
  'every route stop has distance_along_route_m');
select tests.ok(
  (select array_agg(distance_along_route_m order by sequence) = array_agg(distance_along_route_m order by distance_along_route_m)
   from route_stops where route_id = :'route1'),
  'route 1 stop distances increase with sequence');
select tests.ok(
  (select distance_along_route_m < 1 from route_stops where route_id = :'route1' and sequence = 0),
  'first stop sits at the start of the route');

-- ── Driver Ravi starts a trip on Bus 1, route 1 ────────────────────────────
select tests.claims(:'ravi');
set role authenticated;
select (start_trip(:'bus1', :'route1')).id as trip1 \gset
select tests.ok((select count(*) = 1 from trips where status = 'live'), 'driver sees own live trip');
select tests.ok((start_trip(:'bus1', :'route1')).id = :'trip1', 'starting again resumes the same trip');

-- A batch of 10 points (offline queue upload), 5 s apart, ending 10 s ago.
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip1', p.lat, p.lng, 10, 7, now() - make_interval(secs => 10 + (9 - i) * 5)
from generate_series(0, 9) i, tests.pt(:'route1', i * 0.03) p;
reset role;

select tests.ok((select count(*) = 10 from locations where trip_id = :'trip1'), 'all 10 batch points stored');
select tests.ok(
  (select count(*) = 1 from realtime.messages where event = 'position' and topic = 'route:' || :'route1'),
  'a 10-point batch sends exactly one broadcast');
select tests.ok(
  (select bool_and(private) from realtime.messages), 'broadcasts go to private channels');
select tests.ok(
  (select status = 'live' and abs(progress_m - 0.27 * (select ST_Length(path) from routes where id = :'route1')) < 5
   from bus_live where trip_id = :'trip1'),
  'bus_live shows the latest point, live, with the right progress');
select tests.ok(
  (select speed_avg_mps between 5 and 9 from bus_positions where trip_id = :'trip1'),
  'speed is measured from distance travelled');
select tests.ok(
  (select arrived_at is not null from stop_arrivals
   where trip_id = :'trip1' and stop_id = '5a000000-0000-4000-8000-000000000001'),
  'first stop marked arrived');
select tests.ok(
  (select array_agg(rs.sequence order by rs.sequence) = '{0,1}'
   from stop_arrivals sa join route_stops rs on rs.stop_id = sa.stop_id and rs.route_id = :'route1'
   where sa.trip_id = :'trip1' and sa.arrived_at is not null),
  'stops passed in the batch are marked arrived; stops ahead are not');
select tests.ok(
  (select sa.arrived_at <= bp.updated_at - interval '9 seconds'
   from stop_arrivals sa, bus_positions bp
   where sa.trip_id = :'trip1' and bp.trip_id = :'trip1' and sa.stop_id = '5a000000-0000-4000-8000-000000000002'),
  'an arrival inside a batch is timed by the closest point, not the newest');
select tests.ok(
  (select count(*) >= 1 from stop_arrivals where trip_id = :'trip1' and predicted_at is not null and arrived_at is null),
  'ETA predictions recorded for stops within 10 min');

-- ── Bad GPS filter ──────────────────────────────────────────────────────────
select progress_m as prog_before, recorded_at as rec_before from bus_positions where trip_id = :'trip1' \gset
set role authenticated;
-- accuracy 80 m
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip1', p.lat, p.lng, 80, 7, now() - interval '5 seconds' from tests.pt(:'route1', 0.30) p;
-- a 200 km/h jump: 0.7 of the route (~1 km) in 5 s
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip1', p.lat, p.lng, 10, 7, now() - interval '5 seconds' from tests.pt(:'route1', 0.97) p;
reset role;
select tests.ok((select count(*) = 10 from locations where trip_id = :'trip1'), 'inaccurate and jumping points are dropped');
select tests.ok(
  (select progress_m = :'prog_before' and recorded_at = :'rec_before' from bus_positions where trip_id = :'trip1'),
  'bus_positions unchanged by bad points');

-- ── Duplicate and late (offline) points ─────────────────────────────────────
set role authenticated;
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select trip_id, lat, lng, accuracy_m, speed_mps, recorded_at from locations
where trip_id = :'trip1' order by recorded_at desc limit 1;
reset role;
select tests.ok((select count(*) = 10 from locations where trip_id = :'trip1'), 'a re-uploaded duplicate point is ignored');

set role authenticated;
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip1', p.lat, p.lng, 10, 7, now() - interval '200 seconds' from tests.pt(:'route1', 0.0) p;
reset role;
select tests.ok((select count(*) = 11 from locations where trip_id = :'trip1'), 'a late offline point is kept for history');
select tests.ok(
  (select progress_m = :'prog_before' from bus_positions where trip_id = :'trip1'),
  'a late offline point does not move the live marker backwards');

-- ── Phone clock 5 minutes behind ────────────────────────────────────────────
select tests.claims(:'asha');
set role authenticated;
select (start_trip(:'bus2', :'route2')).id as trip2 \gset
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip2', p.lat, p.lng, 10, 7, now() - interval '5 minutes' - make_interval(secs => (4 - i) * 5)
from generate_series(0, 4) i, tests.pt(:'route2', i * 0.015) p;
reset role;
select tests.ok(
  (select status = 'live' from bus_live where trip_id = :'trip2'),
  'a phone whose clock is 5 min behind still shows Live');
select tests.ok(
  (select clock_offset_s between 299 and 330 from trips where id = :'trip2'),
  'clock offset learned from the first points');

-- ── Out-and-back route: the way back is not snapped to the way out ──────────
-- Drive route 2 from 0.06 to 0.94 in steps of 0.02 (≈ 52 m per 5 s).
set role authenticated;
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip2', p.lat, p.lng, 10, 10,
       now() - interval '5 minutes' + make_interval(secs => 5 + i * 5)
from generate_series(0, 44) i, tests.pt(:'route2', 0.06 + i * 0.02) p;
reset role;
select tests.ok(
  (select progress_m > 0.9 * (select ST_Length(path) from routes where id = :'route2')
   from bus_positions where trip_id = :'trip2'),
  'progress keeps growing on the return leg of an out-and-back route');
select tests.ok(
  (select count(*) = 5 from stop_arrivals where trip_id = :'trip2' and arrived_at is not null),
  'every stop on the way out marked arrived exactly once');

-- ── Other drivers and anonymous callers ─────────────────────────────────────
set role authenticated;
-- (a plausible point, so the GPS filter keeps it and RLS has to refuse it)
select tests.throws(
  format('insert into locations (trip_id, lat, lng, recorded_at) select %L, lat, lng, now() from tests.pt(%L, 0.28)',
         :'trip1', :'route1'),
  'a driver cannot add points to another driver''s trip', 'row-level security');
select tests.throws(
  format('select start_trip(%L, %L)', :'bus1', :'route1'),
  'a bus already live with another driver is blocked', 'bus_live');
select tests.throws(
  format('update trips set route_id = %L where id = %L', :'route1', :'trip2'),
  'drivers cannot change a trip''s route', 'permission denied');
select tests.throws('select pin_hash from drivers', 'PIN hashes are never readable', 'permission denied');
reset role;

do $$
declare
  err jsonb;
begin
  perform tests.claims('a0000000-0000-4000-8000-0000000000d2');
  set local role authenticated;
  begin
    perform start_trip('b0000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001');
  exception when others then
    get stacked diagnostics err = pg_exception_detail;
  end;
  reset role;
  perform tests.ok(err->>'driver' = 'Ravi' and err->>'bus' = 'Bus 1', 'the block says which driver has the bus');
end $$;

select tests.claims(null);
set role anon;
select tests.ok((select count(*) = 2 from bus_live), 'anon can read bus_live for a public org');
select tests.throws(
  format('insert into locations (trip_id, lat, lng, recorded_at) select %L, lat, lng, now() from tests.pt(%L, 0.28)',
         :'trip1', :'route1'),
  'anon cannot insert locations', 'permission denied|row-level security');
select tests.throws('select * from drivers', 'anon cannot read drivers', 'permission denied');
select tests.throws('select * from alerts_due()', 'anon cannot call service-only functions', 'permission denied');
select tests.throws(
  format('select apply_point(l) from locations l where trip_id = %L limit 1', :'trip1'),
  'anon cannot call apply_point', 'permission denied');
select tests.ok((select count(*) = 0 from trips), 'anon sees no trips');
select tests.ok((select count(*) = 0 from locations), 'anon sees no raw GPS');
reset role;

-- ── ETA in SQL matches the formula ──────────────────────────────────────────
select tests.ok(
  (select abs(eta_seconds(:'trip1', '5a000000-0000-4000-8000-000000000005')
      - (rs.distance_along_route_m - bp.progress_m) / bp.speed_avg_mps) < 0.01
   from bus_positions bp join route_stops rs on rs.route_id = bp.route_id
   where bp.trip_id = :'trip1' and rs.stop_id = '5a000000-0000-4000-8000-000000000005'),
  'eta_seconds = remaining distance ÷ average speed');
select tests.ok(eta_seconds(:'trip1', '5a000000-0000-4000-8000-000000000001') is null,
  'eta_seconds is null for a stop the bus has passed');

-- ── Ending trips ────────────────────────────────────────────────────────────
select tests.claims(:'ravi');
set role authenticated;
select tests.ok((trip_summary(:'trip1')->>'stops_passed')::int = 2, 'trip summary counts stops passed');
select tests.ok((trip_summary(:'trip1')->>'gaps')::int = 1, 'trip summary counts gaps over 60 s');
select end_trip(:'trip1');
select tests.ok((select status = 'ended' and ended_at is not null and distance_m > 0 from trips where id = :'trip1'),
  'driver ends own trip; distance recorded');
reset role;
select tests.ok(not exists (select 1 from bus_positions where trip_id = :'trip1'), 'ended trip leaves the live map');
select tests.ok(
  exists (select 1 from realtime.messages where event = 'trip_ended' and payload->>'trip_id' = :'trip1'),
  'trip_ended broadcast sent');

-- Points arriving after the trip ended are kept as history only.
select tests.claims(:'ravi');
set role authenticated;
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip1', p.lat, p.lng, 10, 7, now() - interval '1 second' from tests.pt(:'route1', 0.31) p;
reset role;
select tests.ok(not exists (select 1 from bus_positions where trip_id = :'trip1'),
  'a late point after STOP does not bring the bus back');
