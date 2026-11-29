import {
  computeEta,
  formatEta,
  nextBusForStop,
  t,
  toBusOnRoute,
  type BusLive,
  type Eta,
  type NetworkRoute,
} from '@bus/shared';

export interface RouteEta {
  route: NetworkRoute;
  /** The next bus to the stop on this route, if any. */
  next: { bus: BusLive; eta: Extract<Eta, { kind: 'eta' }>; text: string } | null;
  /** Why there is no ETA, in rider words (Content Guidelines statuses). */
  note: string | null;
}

/** ETAs to one stop, per route that serves it (App Flow: "Stop on 2+ routes"). */
export function etasForStop(
  routes: NetworkRoute[],
  buses: BusLive[],
  stopId: string,
  now: Date,
  timeZone: string,
): RouteEta[] {
  const candidates = buses.map(toBusOnRoute);
  return routes
    .filter((r) => r.stops.some((s) => s.id === stopId))
    .map((route) => {
      const stop = route.stops.find((s) => s.id === stopId)!;
      const best = nextBusForStop(candidates, { routeId: route.id, distanceAlongRouteM: Number(stop.distance_along_route_m) });
      if (best) {
        return { route, next: { bus: best.bus.row, eta: best.eta, text: formatEta(best.eta, now, timeZone) }, note: null };
      }
      const onRoute = buses.filter((b) => b.route_id === route.id);
      const offRoute = onRoute.find((b) => b.off_route && b.status !== 'offline');
      const offline = onRoute.find((b) => b.status === 'offline');
      const passed = onRoute.find((b) => Number(b.progress_m) > Number(stop.distance_along_route_m));
      let note = t('rider.msg.noBusOnRoute', { route: route.name });
      if (offRoute) note = t('rider.status.offRoute', { bus: offRoute.label });
      else if (offline) note = t('rider.status.offline', { bus: offline.label });
      else if (passed) note = t('rider.status.passedNoNext', { bus: passed.label });
      return { route, next: null, note };
    });
}

/** ETA of one bus to a stop, or null when the stop isn't on its route. */
export function busEtaToStop(bus: BusLive, routes: NetworkRoute[], stopId: string | null): Eta | null {
  if (!stopId) return null;
  const stop = routes.find((r) => r.id === bus.route_id)?.stops.find((s) => s.id === stopId);
  if (!stop) return null;
  return computeEta({
    stopDistanceM: Number(stop.distance_along_route_m),
    progressM: Number(bus.progress_m),
    speedAvgMps: Number(bus.speed_avg_mps),
    typicalSpeedKmh: Number(bus.typical_speed_kmh),
    offRoute: bus.off_route,
    status: bus.status,
  });
}

export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
