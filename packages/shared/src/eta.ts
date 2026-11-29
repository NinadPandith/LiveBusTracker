import { ARRIVING_UNDER_S, ETA_MIN_SPEED_KMH } from './constants';
import type { BusStatus } from './status';

/**
 * ETA maths. Must give the same answer as eta_seconds() in
 * supabase/migrations/0002_logic.sql; tests in eta.test.ts pin the behaviour.
 *
 * PRD ETA steps:
 *  1. The bus is snapped to its route (done in SQL → progress_m).
 *  2. Remaining distance = stop's distance_along_route_m − bus progress_m.
 *  3. Speed = 2-minute average; under 10 km/h use the route's typical speed.
 *  4. Minutes = distance ÷ speed, rounded up (formatting does the rounding);
 *     "Arriving" under 1 min, "Passed" when the bus is beyond the stop.
 */

export interface EtaInput {
  stopDistanceM: number;
  progressM: number;
  speedAvgMps: number;
  typicalSpeedKmh: number;
  offRoute: boolean;
  status: BusStatus;
}

export type Eta =
  | { kind: 'eta'; seconds: number; arriving: boolean; uncertain: boolean }
  | { kind: 'passed' }
  | { kind: 'off_route' }
  | { kind: 'offline' };

/** The speed used for ETA, in metres per second, after the floor rule. */
export function etaSpeedMps(speedAvgMps: number, typicalSpeedKmh: number): number {
  return speedAvgMps * 3.6 < ETA_MIN_SPEED_KMH ? typicalSpeedKmh / 3.6 : speedAvgMps;
}

/** Raw seconds to the stop, or null when passed. Same as SQL eta_seconds(). */
export function etaSeconds(
  stopDistanceM: number,
  progressM: number,
  speedAvgMps: number,
  typicalSpeedKmh: number,
): number | null {
  if (stopDistanceM < progressM) return null;
  return (stopDistanceM - progressM) / etaSpeedMps(speedAvgMps, typicalSpeedKmh);
}

export function computeEta(input: EtaInput): Eta {
  if (input.status === 'offline') return { kind: 'offline' };
  if (input.offRoute) return { kind: 'off_route' };
  const seconds = etaSeconds(
    input.stopDistanceM,
    input.progressM,
    input.speedAvgMps,
    input.typicalSpeedKmh,
  );
  if (seconds === null) return { kind: 'passed' };
  return {
    kind: 'eta',
    seconds,
    arriving: seconds < ARRIVING_UNDER_S,
    uncertain: input.status === 'delayed',
  };
}

/** Minutes for display: always whole minutes rounded up (Content Guidelines). */
export function etaMinutes(seconds: number): number {
  return Math.max(1, Math.ceil(seconds / 60));
}

export interface BusOnRoute {
  tripId: string;
  routeId: string;
  progressM: number;
  speedAvgMps: number;
  typicalSpeedKmh: number;
  offRoute: boolean;
  status: BusStatus;
}

export interface StopOnRoute {
  routeId: string;
  distanceAlongRouteM: number;
}

export interface NextBus<B extends BusOnRoute> {
  bus: B;
  eta: Extract<Eta, { kind: 'eta' }>;
}

/**
 * The next bus to reach a stop on one route: the soonest bus that has not
 * passed it, is not off route and is not offline (App Flow: "Passed my stop:
 * shows next bus instead").
 */
export function nextBusForStop<B extends BusOnRoute>(buses: B[], stop: StopOnRoute): NextBus<B> | null {
  let best: NextBus<B> | null = null;
  for (const bus of buses) {
    if (bus.routeId !== stop.routeId) continue;
    const eta = computeEta({
      stopDistanceM: stop.distanceAlongRouteM,
      progressM: bus.progressM,
      speedAvgMps: bus.speedAvgMps,
      typicalSpeedKmh: bus.typicalSpeedKmh,
      offRoute: bus.offRoute,
      status: bus.status,
    });
    if (eta.kind !== 'eta') continue;
    if (!best || eta.seconds < best.eta.seconds) best = { bus, eta };
  }
  return best;
}
