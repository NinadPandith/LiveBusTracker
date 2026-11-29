-- Phase 1/2 "done when": a second admin can't see or change your org;
-- plus admin RPCs, driver login lockout, alerts, auto-end and real-time auth.
\set ON_ERROR_STOP 1
\set org '0e000000-0000-4000-8000-000000000001'
\set admin 'a0000000-0000-4000-8000-000000000001'
\set route1 '70000000-0000-4000-8000-000000000001'
\set route2 '70000000-0000-4000-8000-000000000002'
\set bus1 'b0000000-0000-4000-8000-000000000001'
\set bus3 'b0000000-0000-4000-8000-000000000003'
\set ravi 'a0000000-0000-4000-8000-0000000000d1'
\set stop_lib '5a000000-0000-4000-8000-000000000002'
\set stop_hostel '5a000000-0000-4000-8000-000000000005'
\set other 'a0000000-0000-4000-8000-0000000000b2'

insert into auth.users (id, email) values (:'other', 'other-admin@demo.test');

-- ── A second admin creates their own organisation ───────────────────────────
select tests.claims(:'other');
set role authenticated;
select tests.throws($$select create_organisation('Copycat', 'demo-college', 'school')$$,
  'a taken slug is refused', 'slug_taken');
select (create_organisation('Other School', 'other-school', 'school')).id as org_b \gset
select tests.ok(suggest_slug('demo-college') = 'demo-college-2', 'a free alternative slug is suggested');
select tests.ok(is_org_admin(:'org_b') and not is_org_admin(:'org'), 'creator is admin of their own org only');

-- Rider-facing data of a public org is public by design; everything else is not.
select tests.ok((select count(*) = 0 from drivers where org_id = :'org'), 'other admin sees none of our drivers');
select tests.ok((select count(*) = 0 from trips where org_id = :'org'), 'other admin sees none of our trips');
select tests.ok((select count(*) = 0 from locations where org_id = :'org'), 'other admin sees none of our GPS');
select tests.ok((select count(*) = 0 from stop_arrivals), 'other admin sees none of our arrivals');
select tests.ok((select count(*) = 0 from org_members where org_id = :'org'), 'other admin sees none of our admins');
select tests.ok((select count(*) = 0 from fleet_live where org_id = :'org'), 'other admin sees nothing in fleet_live');
update buses set label = 'Hacked' where id = :'bus1';
select tests.ok((select label = 'Bus 1' from buses where id = :'bus1'), 'other admin cannot edit our buses');
delete from routes where id = :'route1';
select tests.ok((select count(*) = 1 from routes where id = :'route1'), 'other admin cannot delete our routes');
update organisations set name = 'Hacked' where id = :'org';
select tests.ok((select name = 'Demo College' from organisations where id = :'org'), 'other admin cannot rename our org');
select tests.throws(format($$select save_route('{"org_id": "%s", "name": "x", "path": [[1,1],[2,2]], "stops": [{"name":"a","lat":1,"lng":1},{"name":"b","lat":2,"lng":2}]}')$$, :'org'),
  'other admin cannot save routes into our org', 'not an admin');
select tests.throws(format($$select invite_admin(%L, 'other-admin@demo.test')$$, :'org'),
  'other admin cannot add themself to our org', 'not an admin');
select tests.ok((eta_report(:'org')->>'n')::int = 0, 'other admin gets no ETA report for our org');
reset role;

-- A private org is invisible to everyone outside it.
update organisations set is_public = false where id = :'org';
select tests.claims(:'other');
set role authenticated;
select tests.ok((select count(*) = 0 from buses where org_id = :'org'), 'private org buses are hidden from other admins');
select tests.ok((select count(*) = 0 from routes where org_id = :'org'), 'private org routes are hidden');
select tests.ok((select count(*) = 0 from bus_live where org_id = :'org'), 'private org live buses are hidden');
reset role;
select tests.claims(null);
set role anon;
select tests.ok((select count(*) = 0 from organisations where id = :'org'), 'anon cannot see a private org');
reset role;
update organisations set is_public = true where id = :'org';

-- ── Our admin: routes editor and invites ────────────────────────────────────
select tests.claims(:'admin');
set role authenticated;
select tests.throws(format($$select save_route('{"org_id": "%s", "name": "One stop", "path": [[12.92,77.49],[12.93,77.50]], "stops": [{"name":"a","lat":12.92,"lng":77.49}]}')$$, :'org'),
  'a route with fewer than 2 stops cannot be saved', 'route_too_few_stops');
select save_route(format($${
  "org_id": "%s", "name": "Library Loop", "colour": "#dc2626", "typical_speed_kmh": 18,
  "path": [[12.9230, 77.4990], [12.9245, 77.5010], [12.9260, 77.5030]],
  "stops": [{"id": "5a000000-0000-4000-8000-000000000001"},
            {"name": "New Canteen", "lat": 12.92525, "lng": 77.5020},
            {"id": "5a000000-0000-4000-8000-000000000003", "lat": 12.9260, "lng": 77.5030}]
}$$, :'org')::jsonb) as new_route \gset
select tests.ok((select count(*) = 3 from route_stops where route_id = :'new_route'), 'new route saved with 3 stops');
select tests.ok((select name = 'New Canteen' from stops s join route_stops rs on rs.stop_id = s.id
                 where rs.route_id = :'new_route' and rs.sequence = 1), 'a new stop is created from the editor');
-- Reorder: swap the last two stops in one save.
select save_route(format($${
  "id": "%s", "org_id": "%s", "name": "Library Loop",
  "path": [[12.9230, 77.4990], [12.9245, 77.5010], [12.9260, 77.5030]],
  "stops": [{"id": "5a000000-0000-4000-8000-000000000001"},
            {"id": "5a000000-0000-4000-8000-000000000003", "lat": 12.9260, "lng": 77.5030},
            {"id": "%s", "lat": 12.92525, "lng": 77.5020}]
}$$, :'new_route', :'org', (select stop_id from route_stops where route_id = :'new_route' and sequence = 1))::jsonb);
select tests.ok((select stop_id = '5a000000-0000-4000-8000-000000000003' from route_stops
                 where route_id = :'new_route' and sequence = 1), 'stops can be reordered in one save');
select tests.ok((select jsonb_array_length(get_network(:'org')->'routes') = 3), 'get_network returns active routes');
select tests.ok(
  (select (r->'path'->0->>0)::float8 = 12.9230
   from jsonb_array_elements(get_network(:'org')->'routes') r where r->>'id' = :'new_route'),
  'get_network returns the path as [lat, lng]');
select tests.ok(invite_admin(:'org', 'Other-Admin@demo.test'), 'admin can add an existing account by email');
select tests.ok(not invite_admin(:'org', 'nobody@demo.test'), 'adding an unknown email reports false');
select tests.ok((select count(*) = 2 from list_admins(:'org')), 'list_admins shows both admins');
reset role;

-- ── Driver login: PIN check and lockout ─────────────────────────────────────
set role service_role;
select tests.ok(driver_login_check('+919900000001', '1234')->>'status' = 'ok', 'right PIN signs in');
select tests.ok(driver_login_check('+919900000001', '1234')->>'password' = 'local-driver-password-1',
  'sign-in returns the hidden account password');
select tests.ok(driver_login_check('+919999999999', '1234')->>'status' = 'not_registered', 'unknown phone is not registered');
select tests.ok((driver_login_check('+919900000001', '0000')->>'tries_left')::int = 4, 'wrong PIN: 4 tries left');
select driver_login_check('+919900000001', '0000');
select driver_login_check('+919900000001', '0000');
select tests.ok((driver_login_check('+919900000001', '0000')->>'tries_left')::int = 1, 'wrong PIN: 1 try left');
select tests.ok(driver_login_check('+919900000001', '0000')->>'status' = 'locked', 'fifth wrong PIN locks');
select tests.ok(driver_login_check('+919900000001', '1234')->>'status' = 'locked', 'even the right PIN waits while locked');
select driver_set_pin('d0000000-0000-4000-8000-000000000001', '4321');
select tests.ok(driver_login_check('+919900000001', '4321')->>'status' = 'ok', 'PIN reset clears the lock');
reset role;

-- ── Alerts: one arrival push per subscription per trip ──────────────────────
insert into push_subscriptions (id, org_id, route_id, stop_id, endpoint, p256dh, auth, lead_min)
values ('5b000000-0000-4000-8000-000000000001', :'org', :'route1', :'stop_hostel',
        'https://push.example/abc', 'key', 'auth', 5);

select tests.claims(:'ravi');
set role authenticated;
select (start_trip(:'bus3', :'route1')).id as trip3 \gset
-- Moving at ~8 m/s, 0.8 of the way along: the hostel is ~250 m (≈ 30 s) away.
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select :'trip3', p.lat, p.lng, 10, 8, now() - make_interval(secs => (9 - i) * 5)
from generate_series(0, 9) i, tests.pt(:'route1', 0.53 + i * 0.03) p;
reset role;

set role service_role;
select tests.ok((select count(*) = 1 from alerts_due() where kind = 'arrival'), 'arrival alert due when ETA ≤ lead time');
select tests.ok((select bus_label = 'Girls Hostel' and stop_name = 'Girls Hostel' and minutes between 1 and 5
                 from alerts_due() where kind = 'arrival'), 'alert carries bus, stop and minutes');
insert into alert_deliveries (subscription_id, trip_id, kind)
values ('5b000000-0000-4000-8000-000000000001', :'trip3', 'arrival');
select tests.ok((select count(*) = 0 from alerts_due()), 'an arrival alert is never repeated');
reset role;

-- The bus goes quiet for 4 minutes before reaching the stop → one delay push.
update bus_positions set updated_at = now() - interval '4 minutes' where trip_id = :'trip3';
set role service_role;
select tests.ok((select count(*) = 1 from alerts_due() where kind = 'delay'), 'delay alert after the bus stalls');
insert into alert_deliveries (subscription_id, trip_id, kind)
values ('5b000000-0000-4000-8000-000000000001', :'trip3', 'delay');
select tests.ok((select count(*) = 0 from alerts_due()), 'a delay alert is never repeated');
reset role;

-- ── Real-time authorisation (private channels) ──────────────────────────────
select tests.claims(null);
set role anon;
select set_config('realtime.topic', 'route:' || :'route1', false);
select tests.ok((select count(*) > 0 from realtime.messages where topic = 'route:' || :'route1'),
  'anon may receive broadcasts for a public route');
reset role;
update organisations set is_public = false where id = :'org';
set role anon;
select tests.ok((select count(*) = 0 from realtime.messages), 'anon may not receive a private org''s broadcasts');
select tests.throws($$insert into realtime.messages (topic, extension, payload, event) values ('route:x', 'broadcast', '{}', 'position')$$,
  'riders cannot send (spoof) broadcasts', 'permission denied|row-level security');
reset role;
update organisations set is_public = true where id = :'org';
select set_config('realtime.topic', '', false);

-- ── Admin force-end, bus deactivation, auto-end ─────────────────────────────
delete from org_members where org_id = :'org' and user_id = :'other'; -- undo the invite above
select tests.claims(:'other');
set role authenticated;
select force_end_trip(:'trip3');
reset role;
select tests.ok((select status = 'live' from trips where id = :'trip3'), 'another org''s admin cannot force-end');

select tests.claims(:'admin');
set role authenticated;
select tests.ok((select count(*) = 1 from fleet_live where trip_id = :'trip3' and driver_name = 'Ravi'),
  'fleet_live shows the driver to our admin');
reset role;

update buses set active = false where id = :'bus3';
select tests.ok((select status = 'force_ended' from trips where id = :'trip3'), 'deactivating a bus ends its live trip');
update buses set active = true where id = :'bus3';

-- A trip that never sent a point is auto-ended after 2 hours.
insert into trips (id, org_id, bus_id, driver_id, route_id, started_at)
values ('7a000000-0000-4000-8000-000000000001', :'org', :'bus3', 'd0000000-0000-4000-8000-000000000001',
        :'route1', now() - interval '3 hours');
select auto_end_trips();
select tests.ok((select status = 'auto_ended' from trips where id = '7a000000-0000-4000-8000-000000000001'),
  'a trip with no points is auto-ended after 2 hours');

-- A bus parked at the last stop for 20+ minutes is auto-ended.
insert into trips (id, org_id, bus_id, driver_id, route_id, started_at)
values ('7a000000-0000-4000-8000-000000000002', :'org', :'bus3', 'd0000000-0000-4000-8000-000000000001',
        :'route1', now() - interval '40 minutes');
insert into locations (trip_id, lat, lng, accuracy_m, speed_mps, recorded_at)
select '7a000000-0000-4000-8000-000000000002', p.lat, p.lng, 10, 0, now() - make_interval(mins => 25 - i)
from generate_series(0, 24) i, tests.pt(:'route1', 1.0) p;
select auto_end_trips();
select tests.ok((select status = 'auto_ended' from trips where id = '7a000000-0000-4000-8000-000000000002'),
  'a bus parked 20 min at the last stop is auto-ended');

-- ── Retention and the alerts job ────────────────────────────────────────────
update locations set received_at = now() - interval '8 days'
where trip_id = '7a000000-0000-4000-8000-000000000002';
select purge_old_data();
select tests.ok(not exists (select 1 from locations where trip_id = '7a000000-0000-4000-8000-000000000002'),
  'raw GPS older than 7 days is purged');
select tests.ok((select count(*) = 3 from cron.job), 'three scheduled jobs registered');

select invoke_send_alerts();
select tests.ok((select count(*) = 0 from net.requests), 'send-alerts is skipped until Vault secrets exist');
