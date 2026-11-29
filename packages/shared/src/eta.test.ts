import { describe, expect, it } from 'vitest';
import { computeEta, etaMinutes, etaSeconds, etaSpeedMps, nextBusForStop, type BusOnRoute } from './eta';

// The same cases are checked against eta_seconds() in supabase/tests.
describe('etaSeconds (must match SQL eta_seconds)', () => {
  it('moving: remaining distance ÷ average speed', () => {
    expect(etaSeconds(1500, 300, 8, 20)).toBeCloseTo(150);
  });

  it('stopped: uses the route typical speed under 10 km/h', () => {
    // 2 m/s = 7.2 km/h → floor to 20 km/h = 5.556 m/s
    expect(etaSpeedMps(2, 20)).toBeCloseTo(20 / 3.6);
    expect(etaSeconds(1300, 300, 2, 20)).toBeCloseTo(1000 / (20 / 3.6));
  });

  it('exactly 10 km/h counts as moving', () => {
    expect(etaSpeedMps(10 / 3.6, 20)).toBeCloseTo(10 / 3.6);
  });

  it('passed stop returns null', () => {
    expect(etaSeconds(200, 300, 8, 20)).toBeNull();
  });

  it('bus at the stop is 0 seconds away', () => {
    expect(etaSeconds(300, 300, 8, 20)).toBe(0);
  });
});

describe('computeEta', () => {
  const base = { stopDistanceM: 1500, progressM: 300, speedAvgMps: 8, typicalSpeedKmh: 20, offRoute: false } as const;

  it('live bus gives a confident ETA', () => {
    expect(computeEta({ ...base, status: 'live' })).toEqual({
      kind: 'eta',
      seconds: 150,
      arriving: false,
      uncertain: false,
    });
  });

  it('delayed bus gives an uncertain ETA', () => {
    const eta = computeEta({ ...base, status: 'delayed' });
    expect(eta.kind === 'eta' && eta.uncertain).toBe(true);
  });

  it('under a minute is "arriving"', () => {
    const eta = computeEta({ ...base, stopDistanceM: 500, status: 'live' });
    expect(eta.kind === 'eta' && eta.arriving).toBe(true);
  });

  it('off route hides the ETA', () => {
    expect(computeEta({ ...base, offRoute: true, status: 'live' })).toEqual({ kind: 'off_route' });
  });

  it('offline hides the ETA', () => {
    expect(computeEta({ ...base, status: 'offline' })).toEqual({ kind: 'offline' });
  });

  it('passed stop', () => {
    expect(computeEta({ ...base, stopDistanceM: 100, status: 'live' })).toEqual({ kind: 'passed' });
  });
});

describe('etaMinutes', () => {
  it('always rounds up', () => {
    expect(etaMinutes(301)).toBe(6);
    expect(etaMinutes(300)).toBe(5);
    expect(etaMinutes(1)).toBe(1);
  });
});

describe('nextBusForStop', () => {
  const bus = (over: Partial<BusOnRoute>): BusOnRoute => ({
    tripId: 't',
    routeId: 'r1',
    progressM: 0,
    speedAvgMps: 8,
    typicalSpeedKmh: 20,
    offRoute: false,
    status: 'live',
    ...over,
  });

  it('skips buses that passed the stop and picks the soonest', () => {
    const buses = [
      bus({ tripId: 'passed', progressM: 900 }),
      bus({ tripId: 'far', progressM: 0 }),
      bus({ tripId: 'near', progressM: 600 }),
    ];
    expect(nextBusForStop(buses, { routeId: 'r1', distanceAlongRouteM: 800 })?.bus.tripId).toBe('near');
  });

  it('ignores other routes, offline and off-route buses', () => {
    const buses = [
      bus({ tripId: 'other', routeId: 'r2' }),
      bus({ tripId: 'offline', status: 'offline' }),
      bus({ tripId: 'off', offRoute: true }),
    ];
    expect(nextBusForStop(buses, { routeId: 'r1', distanceAlongRouteM: 800 })).toBeNull();
  });
});
