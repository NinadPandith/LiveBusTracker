# Backend Schema: Live Bus Tracker

Nov 29, 2026 · @Ninad Pandith M N

The backend is one Supabase Postgres database with PostGIS: 14 tables, 1 view, 5 triggers, 4 Edge Functions and 3 scheduled jobs. It implements the data model in Doc using the free-tier design from Doc, where drivers write GPS points straight to the database.

## Overview

The 14 tables fall into four groups under organisations; trips is the hub that ties a driver, a bus and a route to every GPS point.

![entity map · 14 tables in 4 groups](images/schema-entity-map.png)

entity map · 14 tables in 4 groups

Lines join tables in the same group that reference each other. Across groups: trips points to drivers, buses and routes; push_subscriptions points to routes and stops; alert_deliveries and stop_arrivals point back to trips.

## Tables

Every top-level table carries org_id, so row-level security can keep organisations apart; child tables (route_stops, stop_arrivals, alert_deliveries, driver_credentials) inherit it through their parent. IDs are UUIDs except in locations, which uses a bigint identity because it holds millions of rows.

| Table              | Key columns                                                                                          | Rules                                                                                                           |
|--------------------|------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------------------------------|
| organisations      | id, name, slug, type, timezone, is_public                                                            | slug unique, lowercase, used in /t/{slug}; type ∈ college, school, company, city; timezone default Asia/Kolkata |
| org_members        | org_id, user_id, role                                                                                | Links Supabase Auth users to orgs; role ∈ owner, admin                                                          |
| stops              | id, org_id, name, location (geography point)                                                         | Shared across routes                                                                                            |
| routes             | id, org_id, name, colour, path (geography line), typical_speed_kmh, active                           | typical_speed_kmh default 20 (ETA floor)                                                                        |
| route_stops        | route_id, stop_id, sequence, distance_along_route_m                                                  | Unique (route, sequence) and (route, stop); distance filled by trigger                                          |
| buses              | id, org_id, label, plate_number, default_route_id, active                                            | label ≤ 12 chars (content guidelines)                                                                           |
| drivers            | id, org_id, name, phone, pin_hash, auth_user_id, failed_attempts, locked_until, active               | phone unique across all orgs (login is by phone only)                                                           |
| driver_credentials | driver_id, auth_password                                                                             | Service role only; never exposed to clients                                                                     |
| trips              | id, org_id, bus_id, driver_id, route_id, status, started_at, ended_at, distance_m                    | At most one live trip per bus (partial unique index); status ∈ live, ended, auto_ended, force_ended             |
| locations          | id, trip_id, org_id, lat, lng, accuracy_m, speed_mps, heading, recorded_at, received_at              | Insert-only by the trip's driver; bad points dropped by trigger; kept 7 days                                    |
| bus_positions      | trip_id, org_id, route_id, bus_id, lat, lng, progress_m, speed_avg_mps, off_route_since, recorded_at | One row per live trip; latest position only; drives the map                                                     |
| stop_arrivals      | trip_id, stop_id, predicted_at, arrived_at                                                           | Measures ETA error (PRD success metric)                                                                         |
| push_subscriptions | id, org_id, route_id, stop_id, endpoint, p256dh, auth, lead_min, active                              | endpoint unique; lead_min ∈ 3, 5, 10                                                                            |
| alert_deliveries   | subscription_id, trip_id, kind, sent_at                                                              | Unique (subscription, trip, kind) enforces one alert per trip; kind ∈ arrival, delay                            |

**View:** bus_live joins bus_positions with buses and routes and adds status (live \< 60 s, delayed \< 5 min, otherwise offline) from the age of recorded_at.

## Migration SQL

Run this as the first migration (supabase/migrations/0001_init.sql); it creates the extensions, types, tables and indexes. Triggers and security follow in later sections as migrations 0002 and 0003.

-- 0001_init.sql  
create extension if not exists postgis;  
create extension if not exists pg_cron;  
create extension if not exists pg_net;  
  
create type org_type as enum ('college', 'school', 'company', 'city');  
create type member_role as enum ('owner', 'admin');  
create type trip_status as enum ('live', 'ended', 'auto_ended', 'force_ended');  
create type alert_kind as enum ('arrival', 'delay');  
  
create table organisations (  
id uuid primary key default gen_random_uuid(),  
name text not null,  
slug text not null unique check (slug ~ '^\[a-z0-9-\]{3,40}\$'),  
type org_type not null default 'college',  
timezone text not null default 'Asia/Kolkata',  
is_public boolean not null default true,  
created_at timestamptz not null default now()  
);  
  
create table org_members (  
org_id uuid not null references organisations on delete cascade,  
user_id uuid not null references auth.users on delete cascade,  
role member_role not null default 'admin',  
primary key (org_id, user_id)  
);  
  
create table stops (  
id uuid primary key default gen_random_uuid(),  
org_id uuid not null references organisations on delete cascade,  
name text not null,  
location geography(point, 4326) not null  
);  
  
create table routes (  
id uuid primary key default gen_random_uuid(),  
org_id uuid not null references organisations on delete cascade,  
name text not null check (char_length(name) \<= 24),  
colour text not null default '#2563eb',  
path geography(linestring, 4326) not null,  
typical_speed_kmh numeric not null default 20,  
active boolean not null default true  
);  
  
create table route_stops (  
route_id uuid not null references routes on delete cascade,  
stop_id uuid not null references stops on delete restrict,  
sequence int not null,  
distance_along_route_m numeric, -- set by trigger  
primary key (route_id, sequence),  
unique (route_id, stop_id)  
);  
  
create table buses (  
id uuid primary key default gen_random_uuid(),  
org_id uuid not null references organisations on delete cascade,  
label text not null check (char_length(label) \<= 12),  
plate_number text,  
default_route_id uuid references routes on delete set null,  
active boolean not null default true  
);  
  
create table drivers (  
id uuid primary key default gen_random_uuid(),  
org_id uuid not null references organisations on delete cascade,  
name text not null,  
phone text not null unique check (phone ~ '^\\91\[0-9\]{10}\$'),  
pin_hash text not null, -- bcrypt  
auth_user_id uuid unique references auth.users on delete set null,  
failed_attempts int not null default 0,  
locked_until timestamptz,  
active boolean not null default true  
);  
  
create table driver_credentials ( -- service role only  
driver_id uuid primary key references drivers on delete cascade,  
auth_password text not null  
);  
  
create table trips (  
id uuid primary key default gen_random_uuid(),  
org_id uuid not null references organisations on delete cascade,  
bus_id uuid not null references buses,  
driver_id uuid not null references drivers,  
route_id uuid not null references routes,  
status trip_status not null default 'live',  
started_at timestamptz not null default now(),  
ended_at timestamptz,  
distance_m numeric not null default 0  
);  
create unique index one_live_trip_per_bus on trips (bus_id) where status = 'live';  
create unique index one_live_trip_per_driver on trips (driver_id) where status = 'live';  
  
create table locations (  
id bigint generated always as identity primary key,  
trip_id uuid not null references trips on delete cascade,  
org_id uuid references organisations on delete cascade, -- set by trigger  
lat double precision not null check (lat between -90 and 90),  
lng double precision not null check (lng between -180 and 180),  
accuracy_m real,  
speed_mps real,  
heading real,  
recorded_at timestamptz not null, -- phone clock  
received_at timestamptz not null default now()  
);  
  
create table bus_positions ( -- one row per live trip  
trip_id uuid primary key references trips on delete cascade,  
org_id uuid not null,  
route_id uuid not null,  
bus_id uuid not null,  
lat double precision not null,  
lng double precision not null,  
progress_m numeric not null default 0,  
speed_avg_mps real not null default 0,  
off_route_since timestamptz,  
recorded_at timestamptz not null  
);  
  
create table stop_arrivals (  
trip_id uuid references trips on delete cascade,  
stop_id uuid references stops on delete cascade,  
predicted_at timestamptz, -- first prediction made 10 min out  
arrived_at timestamptz,  
primary key (trip_id, stop_id)  
);  
  
create table push_subscriptions (  
id uuid primary key default gen_random_uuid(),  
org_id uuid not null references organisations on delete cascade,  
route_id uuid not null references routes on delete cascade,  
stop_id uuid not null references stops on delete cascade,  
endpoint text not null unique,  
p256dh text not null,  
auth text not null,  
lead_min int not null default 5 check (lead_min in (3, 5, 10)),  
active boolean not null default true,  
created_at timestamptz not null default now()  
);  
  
create table alert_deliveries (  
subscription_id uuid references push_subscriptions on delete cascade,  
trip_id uuid references trips on delete cascade,  
kind alert_kind not null,  
sent_at timestamptz not null default now(),  
primary key (subscription_id, trip_id, kind)  
);  
  
-- indexes  
create index on stops using gist (location);  
create index on routes using gist (path);  
create index on stops (org_id);  
create index on routes (org_id);  
create index on buses (org_id);  
create index on drivers (org_id);  
create index on trips (org_id, status);  
create index on locations (trip_id, recorded_at);  
create index on locations (received_at); -- retention job  
create index on bus_positions (route_id);  
create index on push_subscriptions (route_id) where active;

## Triggers, views and real-time broadcast

All the live logic runs inside Postgres: each GPS insert is filtered, turned into a live position, checked against stops, and broadcast to that route's riders in the same transaction, with no Edge Function call.

| Trigger                | On                                | Does                                                                                                    |
|------------------------|-----------------------------------|---------------------------------------------------------------------------------------------------------|
| set_stop_distance      | route_stops, before insert/update | Computes distance_along_route_m for the stop                                                            |
| refresh_stop_distances | routes, after update of path      | Recomputes all stop distances when a route is redrawn                                                   |
| filter_location        | locations, before insert          | Drops points with accuracy \> 50 m or implied speed \> 120 km/h; sets org_id                            |
| apply_location         | locations, after insert           | Updates bus_positions, marks stop arrivals, broadcasts to route:{id}                                    |
| close_trip             | trips, before update              | When a trip leaves live: sets ended_at and distance_m, removes its live position, broadcasts trip_ended |

The broadcast uses Supabase's [Broadcast from Database](https://supabase.com/docs/guides/realtime/broadcast): realtime.send(payload, event, topic, private), where private = false makes the channel public so riders need no login. Supabase's own guidance recommends broadcast triggers over postgres_changes for scale.

-- 0002_logic.sql  
  
-- 1. Stop distance along route  
create function set_stop_distance() returns trigger  
language plpgsql as \$\$  
declare r routes;  
begin  
select \* into r from routes where id = new.route_id;  
new.distance_along_route_m :=  
ST_LineLocatePoint(r.path::geometry,  
(select location::geometry from stops where id = new.stop_id))  
\* ST_Length(r.path);  
return new;  
end \$\$;  
create trigger route_stops_distance before insert or update on route_stops  
for each row execute function set_stop_distance();  
  
create function refresh_stop_distances() returns trigger  
language plpgsql as \$\$  
begin  
update route_stops set sequence = sequence where route_id = new.id; -- re-fires trigger above  
return null;  
end \$\$;  
create trigger routes_path_changed after update of path on routes  
for each row execute function refresh_stop_distances();  
  
-- 2. Drop bad GPS points  
create function filter_location() returns trigger  
language plpgsql security definer set search_path = public as \$\$  
declare last bus_positions; secs double precision; dist double precision;  
begin  
if new.accuracy_m is not null and new.accuracy_m \> 50 then return null; end if;  
select \* into last from bus_positions where trip_id = new.trip_id;  
if found and new.recorded_at \> last.recorded_at then  
secs := extract(epoch from new.recorded_at - last.recorded_at);  
dist := ST_Distance(ST_MakePoint(new.lng, new.lat)::geography,  
ST_MakePoint(last.lng, last.lat)::geography);  
if secs \> 0 and dist / secs \> 33.3 then return null; end if; -- \> 120 km/h  
end if;  
new.org_id := (select org_id from trips where id = new.trip_id);  
new.received_at := now();  
return new;  
end \$\$;  
create trigger locations_filter before insert on locations  
for each row execute function filter_location();  
  
-- 3. Live position, stop arrivals, broadcast  
create function apply_location() returns trigger  
language plpgsql security definer set search_path = public as \$\$  
declare  
t trips; r routes; prev bus_positions;  
pt geography; prog numeric; off double precision; spd real;  
begin  
select \* into t from trips where id = new.trip_id;  
if t.status \<\> 'live' then return null; end if;  
select \* into prev from bus_positions where trip_id = t.id;  
if found and new.recorded_at \<= prev.recorded_at then  
return null; -- late offline point: history only  
end if;  
  
select \* into r from routes where id = t.route_id;  
pt := ST_MakePoint(new.lng, new.lat)::geography;  
prog := ST_LineLocatePoint(r.path::geometry, pt::geometry) \* ST_Length(r.path);  
off := ST_Distance(r.path, pt);  
select coalesce(avg(speed_mps), 0) into spd  
from locations  
where trip_id = t.id and recorded_at \> new.recorded_at - interval '2 minutes';  
  
insert into bus_positions as bp  
(trip_id, org_id, route_id, bus_id, lat, lng, progress_m, speed_avg_mps,  
off_route_since, recorded_at)  
values  
(t.id, t.org_id, t.route_id, t.bus_id, new.lat, new.lng, prog, spd,  
case when off \> 200 then new.recorded_at end, new.recorded_at)  
on conflict (trip_id) do update set  
lat = excluded.lat, lng = excluded.lng, progress_m = excluded.progress_m,  
speed_avg_mps = excluded.speed_avg_mps, recorded_at = excluded.recorded_at,  
off_route_since = case when off \> 200  
then coalesce(bp.off_route_since, excluded.recorded_at) end;  
  
insert into stop_arrivals (trip_id, stop_id, arrived_at)  
select t.id, rs.stop_id, new.recorded_at  
from route_stops rs  
where rs.route_id = t.route_id and rs.distance_along_route_m \<= prog + 30  
on conflict (trip_id, stop_id) do update  
set arrived_at = coalesce(stop_arrivals.arrived_at, excluded.arrived_at);  
  
perform realtime.send(  
jsonb_build_object(  
'trip_id', t.id, 'bus_id', t.bus_id, 'lat', new.lat, 'lng', new.lng,  
'progress_m', prog, 'speed_avg_mps', spd, 'recorded_at', new.recorded_at),  
'position', 'route:' \|\| t.route_id, false);  
return null;  
end \$\$;  
create trigger locations_apply after insert on locations  
for each row execute function apply_location();  
  
-- 4. Closing a trip  
create function close_trip() returns trigger  
language plpgsql security definer set search_path = public as \$\$  
begin  
if old.status = 'live' and new.status \<\> 'live' then  
new.ended_at := coalesce(new.ended_at, now());  
new.distance_m := coalesce((  
select ST_Length(ST_MakeLine(ST_MakePoint(lng, lat) order by recorded_at)::geography)  
from locations where trip_id = new.id), 0);  
delete from bus_positions where trip_id = new.id;  
perform realtime.send(jsonb_build_object('trip_id', new.id),  
'trip_ended', 'route:' \|\| new.route_id, false);  
end if;  
return new;  
end \$\$;  
create trigger trips_close before update on trips  
for each row execute function close_trip();  
  
-- 5. Rider view  
create view bus_live with (security_invoker = true) as  
select bp.trip_id, bp.org_id, bp.route_id, bp.bus_id,  
b.label, r.name as route_name, r.colour,  
bp.lat, bp.lng, bp.progress_m, bp.speed_avg_mps, r.typical_speed_kmh,  
(bp.off_route_since \< now() - interval '2 minutes') is true as off_route,  
bp.recorded_at,  
case when bp.recorded_at \> now() - interval '60 seconds' then 'live'  
when bp.recorded_at \> now() - interval '5 minutes' then 'delayed'  
else 'offline' end as status  
from bus_positions bp  
join buses b on b.id = bp.bus_id  
join routes r on r.id = bp.route_id;  
  
-- 6. ETA (same maths as packages/shared/eta.ts)  
create function eta_seconds(p_trip uuid, p_stop uuid) returns numeric  
language sql stable as \$\$  
select case  
when rs.distance_along_route_m \< bl.progress_m then null -- passed  
else (rs.distance_along_route_m - bl.progress_m) /  
case when bl.speed_avg_mps \* 3.6 \< 10  
then bl.typical_speed_kmh / 3.6 else bl.speed_avg_mps end  
end  
from bus_live bl  
join route_stops rs on rs.route_id = bl.route_id and rs.stop_id = p_stop  
where bl.trip_id = p_trip and not bl.off_route;  
\$\$;

The speed floor in eta_seconds follows PRD rule 3: below 10 km/h, use the route's typical speed so a short halt doesn't blow up the ETA.

## Security

Three kinds of caller hit the database, and row-level security (RLS) gives each only what its screens need. Riders are anonymous, drivers and admins are Supabase Auth users, and the service role is used only inside Edge Functions.

| Caller         | How they sign in                                                                                        | Can read                                             | Can write                                                           |
|----------------|---------------------------------------------------------------------------------------------------------|------------------------------------------------------|---------------------------------------------------------------------|
| Rider          | None (anon key)                                                                                         | Public orgs' routes, stops, buses, bus_live          | Nothing directly; alerts go through subscribe-alert                 |
| Driver         | Phone + PIN via driver-login, which returns a normal Supabase session for the driver's hidden auth user | Own org's buses and routes; own driver row and trips | Start own trip, insert locations for own trips, end own trip        |
| Admin          | Email via Supabase Auth; linked by org_members                                                          | Everything in their org                              | Everything in their org, except driver PINs (through manage-driver) |
| Edge Functions | Service role key                                                                                        | All                                                  | All (bypasses RLS)                                                  |

-- 0003_security.sql  
  
-- helpers (security definer avoids recursive RLS lookups)  
create function is_org_admin(p_org uuid) returns boolean  
language sql stable security definer set search_path = public as \$\$  
select exists (select 1 from org_members where org_id = p_org and user_id = auth.uid());  
\$\$;  
create function current_driver() returns drivers  
language sql stable security definer set search_path = public as \$\$  
select \* from drivers where auth_user_id = auth.uid() and active;  
\$\$;  
create function can_view_org(p_org uuid) returns boolean  
language sql stable security definer set search_path = public as \$\$  
select (select is_public from organisations where id = p_org)  
or is_org_admin(p_org)  
or (current_driver()).org_id = p_org;  
\$\$;  
  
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
alter table push_subscriptions enable row level security; -- no policies: via functions  
alter table alert_deliveries enable row level security; -- no policies: via functions  
  
-- organisations  
create policy org_read on organisations for select using (can_view_org(id));  
create policy org_write on organisations for update using (is_org_admin(id));  
  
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
  
-- drivers: admins see their org; a driver sees only themself  
create policy drivers_admin on drivers for select using (is_org_admin(org_id));  
create policy drivers_self on drivers for select using (auth_user_id = auth.uid());  
  
-- trips  
create policy trips_admin_read on trips for select using (is_org_admin(org_id));  
create policy trips_driver_read on trips for select using (driver_id = (current_driver()).id);  
create policy trips_driver_start on trips for insert with check (  
driver_id = (current_driver()).id  
and org_id = (current_driver()).org_id  
and exists (select 1 from buses b where b.id = bus_id and b.org_id = trips.org_id and b.active)  
and exists (select 1 from routes r where r.id = route_id and r.org_id = trips.org_id and r.active));  
create policy trips_driver_end on trips for update  
using (driver_id = (current_driver()).id and status = 'live')  
with check (driver_id = (current_driver()).id and status in ('live', 'ended'));  
  
-- locations: insert-only for the trip's driver  
create policy locations_driver_insert on locations for insert with check (  
exists (select 1 from trips t where t.id = trip_id and t.driver_id = (current_driver()).id));  
create policy locations_admin_read on locations for select using (is_org_admin(org_id));  
  
-- live positions: anyone who can view the org  
create policy positions_read on bus_positions for select using (can_view_org(org_id));  
  
-- ETA error metric: admins  
create policy arrivals_admin on stop_arrivals for select using (  
exists (select 1 from trips t where t.id = trip_id and is_org_admin(t.org_id)));  
  
-- admin RPCs  
create function create_organisation(p_name text, p_slug text, p_type org_type)  
returns organisations language plpgsql security definer set search_path = public as \$\$  
declare o organisations;  
begin  
insert into organisations (name, slug, type) values (p_name, p_slug, p_type) returning \* into o;  
insert into org_members (org_id, user_id, role) values (o.id, auth.uid(), 'owner');  
return o;  
end \$\$;  
  
create function force_end_trip(p_trip uuid) returns void  
language plpgsql security definer set search_path = public as \$\$  
begin  
update trips set status = 'force_ended'  
where id = p_trip and status = 'live' and is_org_admin(org_id);  
end \$\$;

**Private organisations (PRD R10, P2):** set is_public = false, require rider sign-in by email domain, and switch the broadcast to private channels (private = true) with RLS on realtime.messages. Until then, anyone with a route's ID can subscribe to its positions, which is acceptable for public college shuttles.

## Edge Functions, scheduled jobs and API contracts

Only four jobs need server code with secrets: driver login, driver management, alert sign-up and sending alerts. Everything else is plain supabase-js calls checked by RLS.

**Edge Functions**

| Function        | Caller                              | Request                                                                                                | Response                                                                                                                                                            | Notes                                                                                                                                                                                                                                                                                                                        |
|-----------------|-------------------------------------|--------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| driver-login    | Driver app (anon)                   | POST {phone, pin}                                                                                      | 200 {access_token, refresh_token, driver: {id, name, org_id}} · 401 {error: "wrong_pin", tries_left} · 423 {error: "locked", until} · 404 {error: "not_registered"} | bcrypt-compares PIN; 5 failures → 10 min lock; then signs in the driver's hidden auth user (d-{id}@drivers.invalid) with the password from driver_credentials                                                                                                                                                                |
| manage-driver   | Admin (JWT)                         | POST {action: "create" \| "reset_pin" \| "deactivate", driver_id?, name?, phone?}                      | 200 {driver_id, pin?} (PIN shown once) · 403 if not org admin                                                                                                       | Creates the hidden auth user with a random password; stores PIN hash only                                                                                                                                                                                                                                                    |
| subscribe-alert | Rider (anon)                        | POST {route_id, stop_id, lead_min, subscription: {endpoint, keys: {p256dh, auth}}} · DELETE {endpoint} | 200 {ok: true} · 400 on invalid stop/route pair                                                                                                                     | Upserts by endpoint; checks the org is public                                                                                                                                                                                                                                                                                |
| send-alerts     | pg_cron, every minute (service key) | POST {}                                                                                                | 200 {sent, removed}                                                                                                                                                 | For each live trip × active subscription on its route: if eta_seconds ≤ lead_min × 60 and no arrival delivery → web push + insert delivery. If the bus is delayed ≥ 3 min after an arrival alert → one delay push. Writes stop_arrivals.predicted_at the first time ETA ≤ 10 min. Deletes subscriptions that return HTTP 410 |

**Scheduled jobs (pg_cron runs in UTC)**

-- project URL and service key stored in Supabase Vault  
select cron.schedule('send-alerts', '\* \* \* \* \*', \$\$  
select net.http_post(  
url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')  
\|\| '/functions/v1/send-alerts',  
headers := jsonb_build_object(  
'Authorization', 'Bearer ' \|\| (select decrypted_secret from vault.decrypted_secrets  
where name = 'service_role_key'),  
'Content-Type', 'application/json'),  
body := '{}'::jsonb);  
\$\$);  
  
-- auto-end: 20 min stationary at the last stop, or no update for 2 hours  
create function auto_end_trips() returns void  
language sql security definer set search_path = public as \$\$  
update trips t set status = 'auto_ended'  
from bus_positions bp  
where bp.trip_id = t.id and t.status = 'live'  
and t.started_at \< now() - interval '20 minutes'  
and (  
bp.recorded_at \< now() - interval '2 hours'  
or (  
bp.progress_m \>= (select max(distance_along_route_m) from route_stops  
where route_id = t.route_id) - 50  
and not exists (  
select 1 from locations l  
where l.trip_id = t.id and l.recorded_at \> now() - interval '20 minutes'  
and ST_Distance(ST_MakePoint(l.lng, l.lat)::geography,  
ST_MakePoint(bp.lng, bp.lat)::geography) \> 50)));  
\$\$;  
select cron.schedule('auto-end-trips', '\* \* \* \* \*', 'select auto_end_trips()');  
  
-- retention: 03:00 IST = 21:30 UTC  
select cron.schedule('purge-locations', '30 21 \* \* \*',  
\$\$ delete from locations where received_at \< now() - interval '7 days' \$\$);

**Client API calls (supabase-js)**

| App    | Action                          | Call                                                                                                                            |
|--------|---------------------------------|---------------------------------------------------------------------------------------------------------------------------------|
| Rider  | Load org                        | from('organisations').select('id,name').eq('slug', slug).single()                                                               |
| Rider  | Load routes + stops             | from('routes').select('\*, route_stops(sequence, distance_along_route_m, stops(\*))').eq('org_id', id).eq('active', true)       |
| Rider  | Initial bus positions           | from('bus_live').select('\*').eq('route_id', routeId)                                                                           |
| Rider  | Live updates                    | channel('route:' + routeId).on('broadcast', {event: 'position'}, …).on('broadcast', {event: 'trip_ended'}, …).subscribe()       |
| Rider  | Fallback when real-time is full | Poll bus_live every 10 s                                                                                                        |
| Driver | Start trip                      | from('trips').insert({org_id, bus_id, driver_id, route_id}).select().single()                                                   |
| Driver | Send points                     | from('locations').insert(points), an array of up to 100 queued points                                                           |
| Driver | End trip                        | from('trips').update({status: 'ended'}).eq('id', tripId)                                                                        |
| Admin  | Create org                      | rpc('create_organisation', {p_name, p_slug, p_type})                                                                            |
| Admin  | Fleet dashboard                 | from('bus_live').select('\*').eq('org_id', orgId) + channel per route                                                           |
| Admin  | Force-end                       | rpc('force_end_trip', {p_trip})                                                                                                 |
| Admin  | ETA error report                | from('stop_arrivals').select('\*, trips!inner(route_id, org_id)').not('predicted_at', 'is', null).not('arrived_at', 'is', null) |

## Data retention and capacity

With 7-day retention, the pilot holds about 0.6 million location rows at a time, roughly 150 MB with indexes, which is under a third of the 500 MB free database. Estimates use the Tech Stack doc's pilot load: 20 buses, 6 hours a day, 26 days a month, one point every 5 s.

| Data               | Kept for                           | Rows at steady state | Approx. size         | Why                                                  |
|--------------------|------------------------------------|----------------------|----------------------|------------------------------------------------------|
| locations          | 7 days                             | ~600k                | ~150 MB with indexes | Raw GPS is only needed for debugging and trip replay |
| bus_positions      | While trip is live                 | ≤ 20                 | Tiny                 | Deleted when the trip ends                           |
| trips              | Forever                            | ~20 per day          | \< 5 MB a year       | Trip history and on-time reports (PRD R11)           |
| stop_arrivals      | Forever                            | ~200 per day         | \< 20 MB a year      | ETA error metric                                     |
| alert_deliveries   | 90 days (add a job when needed)    | Grows with riders    | Small                | Only needed to avoid duplicate alerts                |
| push_subscriptions | Until the browser returns HTTP 410 | One per rider device | Small                | Cleaned up by send-alerts                            |
| realtime.messages  | 3 days (Supabase-managed)          | —                    | —                    | Supabase deletes broadcast messages after 3 days     |

**Watch these after the first pilot week:** database size, Realtime peak connections and messages on Supabase's usage page. If size passes 350 MB, cut location retention to 3 days before paying for an upgrade.

**Write load:** about 4 inserts a second at peak (20 buses ÷ 5 s), each running two triggers, which is light for Postgres. If the fleet grows past ~200 buses, move apply_location work to batch updates or upgrade the database.
