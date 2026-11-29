-- 0001 · Extensions, types, tables and indexes.
-- Source: docs/specs/05-backend-schema.md ("Migration SQL"), with the changes
-- listed in docs/decisions.md (clock offset, updated_at, private broadcast).

create schema if not exists extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_cron;
-- pg_net is always available on Supabase; local test databases may not have it.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;

create type org_type as enum ('college', 'school', 'company', 'city');
create type member_role as enum ('owner', 'admin');
create type trip_status as enum ('live', 'ended', 'auto_ended', 'force_ended');
create type alert_kind as enum ('arrival', 'delay');

-- ── Organisations and people ────────────────────────────────────────────────

create table organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  type org_type not null default 'college',
  timezone text not null default 'Asia/Kolkata',
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create table org_members (
  org_id uuid not null references organisations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role member_role not null default 'admin',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

-- ── Network: stops, routes, buses ───────────────────────────────────────────

create table stops (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  location extensions.geography(point, 4326) not null
);

create table routes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  colour text not null default '#2563eb' check (colour ~ '^#[0-9a-fA-F]{6}$'),
  path extensions.geography(linestring, 4326) not null,
  typical_speed_kmh numeric not null default 20 check (typical_speed_kmh between 5 and 80),
  active boolean not null default true
);

create table route_stops (
  route_id uuid not null references routes on delete cascade,
  stop_id uuid not null references stops on delete restrict,
  sequence int not null check (sequence >= 0),
  distance_along_route_m numeric, -- set by trigger
  primary key (route_id, sequence),
  unique (route_id, stop_id)
);

create table buses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations on delete cascade,
  label text not null check (char_length(label) between 1 and 12),
  plate_number text check (char_length(plate_number) <= 20),
  default_route_id uuid references routes on delete set null,
  active boolean not null default true
);

create table drivers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  phone text not null unique check (phone ~ '^\+91[0-9]{10}$'),
  pin_hash text not null, -- bcrypt via pgcrypto crypt()
  auth_user_id uuid unique references auth.users on delete set null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  active boolean not null default true
);

create table driver_credentials ( -- service role only
  driver_id uuid primary key references drivers on delete cascade,
  auth_password text not null
);

-- ── Trips and GPS ───────────────────────────────────────────────────────────

create table trips (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organisations on delete cascade,
  bus_id uuid not null references buses,
  driver_id uuid not null references drivers,
  route_id uuid not null references routes,
  status trip_status not null default 'live',
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  distance_m numeric not null default 0,
  -- Smallest (server time − phone time) seen on this trip, in seconds.
  -- Corrects phones whose clock is wrong; see docs/decisions.md.
  clock_offset_s double precision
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
  heading real,
  progress_m numeric not null default 0,
  speed_avg_mps real not null default 0,
  off_route_since timestamptz,
  recorded_at timestamptz not null, -- phone clock of the latest point (ordering)
  updated_at timestamptz not null   -- server-clock estimate of that moment (status)
);

create table stop_arrivals (
  trip_id uuid references trips on delete cascade,
  stop_id uuid references stops on delete cascade,
  predicted_at timestamptz, -- first prediction made 10 min out
  predicted_made_at timestamptz,
  arrived_at timestamptz,
  primary key (trip_id, stop_id)
);

-- ── Alerts ──────────────────────────────────────────────────────────────────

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

-- ── Indexes ─────────────────────────────────────────────────────────────────

create index on stops using gist (location);
create index on routes using gist (path);
create index on stops (org_id);
create index on routes (org_id);
create index on buses (org_id);
create index on drivers (org_id);
create index on org_members (user_id);
create index on trips (org_id, status);
create index on trips (driver_id, started_at desc);
create index on locations (trip_id, recorded_at);
create index on locations (received_at); -- retention job
create index on bus_positions (route_id);
create index on bus_positions (org_id);
create index on push_subscriptions (route_id) where active;
create index on alert_deliveries (sent_at);
