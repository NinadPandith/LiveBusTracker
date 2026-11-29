-- Local demo data: one org, 2 routes, 10 stops, 3 buses, 2 drivers, 1 admin.
-- Runs automatically on `supabase db reset` (local only, never in production).
--
--   Admin sign-in:  admin@demo.test / demo-password-123
--   Drivers:        +919900000001 PIN 1234 (Ravi)
--                   +919900000002 PIN 5678 (Asha)
--   Rider link:     http://localhost:3000/t/demo-college
--
-- The routes are placeholders around a Bengaluru campus. Redraw them along
-- real roads near your college in the admin routes editor (Phase 1 task).

-- ── Auth users (admin + the drivers' hidden accounts) ──────────────────────
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
values
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000001', 'authenticated',
   'authenticated', 'admin@demo.test', extensions.crypt('demo-password-123', extensions.gen_salt('bf')),
   now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-0000000000d1', 'authenticated',
   'authenticated', 'd-d0000000-0000-4000-8000-000000000001@drivers.invalid',
   extensions.crypt('local-driver-password-1', extensions.gen_salt('bf')),
   now(), '{"provider":"email","providers":["email"],"role":"driver"}', '{}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-0000000000d2', 'authenticated',
   'authenticated', 'd-d0000000-0000-4000-8000-000000000002@drivers.invalid',
   extensions.crypt('local-driver-password-2', extensions.gen_salt('bf')),
   now(), '{"provider":"email","providers":["email"],"role":"driver"}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.id in ('a0000000-0000-4000-8000-000000000001',
               'a0000000-0000-4000-8000-0000000000d1',
               'a0000000-0000-4000-8000-0000000000d2');

-- ── Organisation ──────────────────────────────────────────────────────────
insert into organisations (id, name, slug, type)
values ('0e000000-0000-4000-8000-000000000001', 'Demo College', 'demo-college', 'college');

insert into org_members (org_id, user_id, role)
values ('0e000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'owner');

-- ── Stops ─────────────────────────────────────────────────────────────────
insert into stops (id, org_id, name, location) values
  ('5a000000-0000-4000-8000-000000000001', '0e000000-0000-4000-8000-000000000001', 'Main Gate',     'SRID=4326;POINT(77.4990 12.9230)'),
  ('5a000000-0000-4000-8000-000000000002', '0e000000-0000-4000-8000-000000000001', 'Library',       'SRID=4326;POINT(77.5010 12.9245)'),
  ('5a000000-0000-4000-8000-000000000003', '0e000000-0000-4000-8000-000000000001', 'Admin Block',   'SRID=4326;POINT(77.5030 12.9260)'),
  ('5a000000-0000-4000-8000-000000000004', '0e000000-0000-4000-8000-000000000001', 'Sports Ground', 'SRID=4326;POINT(77.5050 12.9285)'),
  ('5a000000-0000-4000-8000-000000000005', '0e000000-0000-4000-8000-000000000001', 'Girls Hostel',  'SRID=4326;POINT(77.5070 12.9310)'),
  ('5a000000-0000-4000-8000-000000000006', '0e000000-0000-4000-8000-000000000001', 'Metro Station', 'SRID=4326;POINT(77.4870 12.9160)'),
  ('5a000000-0000-4000-8000-000000000007', '0e000000-0000-4000-8000-000000000001', 'Bus Depot',     'SRID=4326;POINT(77.4900 12.9175)'),
  ('5a000000-0000-4000-8000-000000000008', '0e000000-0000-4000-8000-000000000001', 'Market Road',   'SRID=4326;POINT(77.4930 12.9192)'),
  ('5a000000-0000-4000-8000-000000000009', '0e000000-0000-4000-8000-000000000001', 'Temple Circle', 'SRID=4326;POINT(77.4960 12.9210)'),
  ('5a000000-0000-4000-8000-000000000010', '0e000000-0000-4000-8000-000000000001', 'Boys Hostel',   'SRID=4326;POINT(77.5000 12.9200)');

-- ── Routes ────────────────────────────────────────────────────────────────
-- Route 1 runs one way from the main gate to the girls' hostel.
-- Route 2 is out-and-back: metro → main gate → metro along the same road.
insert into routes (id, org_id, name, colour, path, typical_speed_kmh) values
  ('70000000-0000-4000-8000-000000000001', '0e000000-0000-4000-8000-000000000001',
   'Main Gate → Hostel', '#2563eb',
   'SRID=4326;LINESTRING(77.4990 12.9230, 77.5010 12.9245, 77.5030 12.9260, 77.5050 12.9285, 77.5070 12.9310)', 20),
  ('70000000-0000-4000-8000-000000000002', '0e000000-0000-4000-8000-000000000001',
   'Metro ⇄ Campus', '#16a34a',
   'SRID=4326;LINESTRING(77.4870 12.9160, 77.4900 12.9175, 77.4930 12.9192, 77.4960 12.9210, 77.4990 12.9230, 77.4960 12.9210, 77.4930 12.9192, 77.4900 12.9175, 77.4870 12.9160)', 22);

insert into route_stops (route_id, stop_id, sequence) values
  ('70000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000001', 0),
  ('70000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000002', 1),
  ('70000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000003', 2),
  ('70000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000004', 3),
  ('70000000-0000-4000-8000-000000000001', '5a000000-0000-4000-8000-000000000005', 4),
  ('70000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000006', 0),
  ('70000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000007', 1),
  ('70000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000008', 2),
  ('70000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000009', 3),
  ('70000000-0000-4000-8000-000000000002', '5a000000-0000-4000-8000-000000000001', 4);

-- ── Buses and drivers ─────────────────────────────────────────────────────
insert into buses (id, org_id, label, plate_number, default_route_id) values
  ('b0000000-0000-4000-8000-000000000001', '0e000000-0000-4000-8000-000000000001', 'Bus 1', 'KA01AB1234', '70000000-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-000000000002', '0e000000-0000-4000-8000-000000000001', 'Bus 2', 'KA01AB5678', '70000000-0000-4000-8000-000000000002'),
  ('b0000000-0000-4000-8000-000000000003', '0e000000-0000-4000-8000-000000000001', 'Girls Hostel', 'KA01CD9012', null);

insert into drivers (id, org_id, name, phone, pin_hash, auth_user_id) values
  ('d0000000-0000-4000-8000-000000000001', '0e000000-0000-4000-8000-000000000001', 'Ravi', '+919900000001',
   extensions.crypt('1234', extensions.gen_salt('bf', 8)), 'a0000000-0000-4000-8000-0000000000d1'),
  ('d0000000-0000-4000-8000-000000000002', '0e000000-0000-4000-8000-000000000001', 'Asha', '+919900000002',
   extensions.crypt('5678', extensions.gen_salt('bf', 8)), 'a0000000-0000-4000-8000-0000000000d2');

insert into driver_credentials (driver_id, auth_password) values
  ('d0000000-0000-4000-8000-000000000001', 'local-driver-password-1'),
  ('d0000000-0000-4000-8000-000000000002', 'local-driver-password-2');
