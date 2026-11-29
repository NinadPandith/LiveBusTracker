/**
 * Shapes of what the database returns to the apps. These mirror the SQL in
 * supabase/migrations; keep them in step when a migration changes a column.
 * (`pnpm db:types` can also generate full table types from a local database.)
 */
import type { BusOnRoute } from './eta';
import { type BusStatus, ageSeconds, statusFromAge } from './status';

export type OrgType = 'college' | 'school' | 'company' | 'city';
export type TripStatus = 'live' | 'ended' | 'auto_ended' | 'force_ended';
export type LatLngTuple = [lat: number, lng: number];

export interface Organisation {
  id: string;
  name: string;
  slug: string;
  type: OrgType;
  timezone: string;
  is_public: boolean;
}

export interface NetworkStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface RouteStop extends NetworkStop {
  sequence: number;
  distance_along_route_m: number;
}

export interface NetworkRoute {
  id: string;
  name: string;
  colour: string;
  typical_speed_kmh: number;
  active: boolean;
  length_m: number;
  path: LatLngTuple[];
  stops: RouteStop[];
}

/** get_network(p_org) */
export interface Network {
  routes: NetworkRoute[];
  stops: NetworkStop[];
}

/** A row of the bus_live view. */
export interface BusLive {
  trip_id: string;
  org_id: string;
  route_id: string;
  bus_id: string;
  label: string;
  route_name: string;
  colour: string;
  lat: number;
  lng: number;
  heading: number | null;
  progress_m: number;
  speed_avg_mps: number;
  typical_speed_kmh: number;
  off_route: boolean;
  off_route_since: string | null;
  updated_at: string;
  status: BusStatus;
}

/** A row of the fleet_live view (admins only). */
export interface FleetLive extends BusLive {
  driver_id: string;
  driver_name: string;
  driver_phone: string;
  started_at: string;
}

/** Payload of the 'position' broadcast on route:{id}. */
export interface PositionBroadcast {
  trip_id: string;
  bus_id: string;
  route_id: string;
  lat: number;
  lng: number;
  heading: number | null;
  progress_m: number;
  speed_avg_mps: number;
  off_route_since: string | null;
  updated_at: string;
}

/** Payload of the 'trip_ended' broadcast on route:{id}. */
export interface TripEndedBroadcast {
  trip_id: string;
  bus_id: string;
  status: TripStatus;
}

export interface Bus {
  id: string;
  org_id: string;
  label: string;
  plate_number: string | null;
  default_route_id: string | null;
  active: boolean;
}

export interface DriverRow {
  id: string;
  org_id: string;
  name: string;
  phone: string;
  active: boolean;
  locked_until: string | null;
}

export interface Trip {
  id: string;
  org_id: string;
  bus_id: string;
  driver_id: string;
  route_id: string;
  status: TripStatus;
  started_at: string;
  ended_at: string | null;
  distance_m: number;
}

/** driver_board() */
export interface DriverBoard {
  driver: { id: string; name: string; org_id: string };
  org: { id: string; name: string; slug: string; timezone: string };
  buses: {
    id: string;
    label: string;
    plate_number: string | null;
    default_route_id: string | null;
    live_trip_id: string | null;
    live_driver_name: string | null;
    live_is_mine: boolean | null;
  }[];
  routes: { id: string; name: string; colour: string }[];
  live_trip: { id: string; bus_id: string; route_id: string; started_at: string } | null;
}

/** trip_summary(p_trip) */
export interface TripSummary {
  id: string;
  status: TripStatus;
  started_at: string;
  ended_at: string | null;
  duration_s: number;
  distance_m: number;
  stops_passed: number;
  gaps: number;
}

/** eta_report(p_org) */
export interface EtaReport {
  n: number;
  median_error_s: number | null;
  p90_error_s: number | null;
}

/** driver-login Edge Function responses. */
export type DriverLoginResponse =
  | {
      access_token: string;
      refresh_token: string;
      driver: { id: string; name: string; org_id: string };
    }
  | { error: 'wrong_pin'; tries_left: number }
  | { error: 'locked'; until: string }
  | { error: 'not_registered' }
  | { error: 'bad_request' | 'server_error' };

/** One GPS point as the driver app sends it (insert into locations). */
export interface LocationPoint {
  trip_id: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  speed_mps: number | null;
  heading: number | null;
  recorded_at: string;
}

/** Merge a broadcast into a bus_live row; the status is recomputed from age. */
export function applyPosition(row: BusLive, p: PositionBroadcast, now: Date = new Date()): BusLive {
  const offRoute =
    p.off_route_since !== null && now.getTime() - new Date(p.off_route_since).getTime() > 120_000;
  return {
    ...row,
    lat: p.lat,
    lng: p.lng,
    heading: p.heading,
    progress_m: Number(p.progress_m),
    speed_avg_mps: Number(p.speed_avg_mps),
    off_route_since: p.off_route_since,
    off_route: offRoute,
    updated_at: p.updated_at,
    status: statusFromAge(ageSeconds(p.updated_at, now)),
  };
}

/** Recompute a row's status and off-route flag for the current time. */
export function refreshStatus(row: BusLive, now: Date = new Date()): BusLive {
  const status = statusFromAge(ageSeconds(row.updated_at, now));
  const offRoute =
    row.off_route_since !== null && now.getTime() - new Date(row.off_route_since).getTime() > 120_000;
  return status === row.status && offRoute === row.off_route ? row : { ...row, status, off_route: offRoute };
}

export function toBusOnRoute(row: BusLive): BusOnRoute & { row: BusLive } {
  return {
    tripId: row.trip_id,
    routeId: row.route_id,
    progressM: Number(row.progress_m),
    speedAvgMps: Number(row.speed_avg_mps),
    typicalSpeedKmh: Number(row.typical_speed_kmh),
    offRoute: row.off_route,
    status: row.status,
    row,
  };
}
