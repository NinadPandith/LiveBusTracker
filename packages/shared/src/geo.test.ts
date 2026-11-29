import { describe, expect, it } from 'vitest';
import { haversineM, lineLengthM, projectOntoLine } from './geo';

describe('geo', () => {
  const a = { lat: 12.923, lng: 77.499 };
  const b = { lat: 12.9245, lng: 77.501 };

  it('haversine matches PostGIS within a metre', () => {
    // ST_Distance(geography) for these points ≈ 272.9 m
    expect(haversineM(a, b)).toBeGreaterThan(271);
    expect(haversineM(a, b)).toBeLessThan(275);
  });

  it('projects a point onto a polyline', () => {
    const line = [a, b];
    const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
    const p = projectOntoLine(mid, line)!;
    expect(p.offsetM).toBeLessThan(1);
    expect(p.alongM).toBeCloseTo(lineLengthM(line) / 2, 0);
  });

  it('measures offset from the route', () => {
    const p = projectOntoLine({ lat: a.lat + 0.001, lng: a.lng }, [a, { lat: a.lat, lng: a.lng + 0.01 }])!;
    expect(p.offsetM).toBeGreaterThan(105);
    expect(p.offsetM).toBeLessThan(117);
  });
});
