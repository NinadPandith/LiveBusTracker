/** Small geometry helpers that run in the browser and on the phone (no PostGIS). */

export interface LatLng {
  lat: number;
  lng: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Total length of a polyline in metres. */
export function lineLengthM(line: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += haversineM(line[i - 1]!, line[i]!);
  return total;
}

export interface Projection {
  /** Distance along the line to the closest point, in metres. */
  alongM: number;
  /** Distance from the point to the line, in metres. */
  offsetM: number;
  /** The closest point on the line. */
  point: LatLng;
}

/**
 * Closest point on a polyline. Uses a local equirectangular projection per
 * segment, which is accurate to well under a metre at city scale.
 */
export function projectOntoLine(p: LatLng, line: LatLng[]): Projection | null {
  if (line.length === 0) return null;
  if (line.length === 1) {
    return { alongM: 0, offsetM: haversineM(p, line[0]!), point: line[0]! };
  }
  let best: Projection | null = null;
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const kx = Math.cos(toRad((a.lat + b.lat) / 2));
    const ax = a.lng * kx;
    const ay = a.lat;
    const bx = b.lng * kx;
    const by = b.lat;
    const px = p.lng * kx;
    const py = p.lat;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    const point = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    const segLen = haversineM(a, b);
    const offsetM = haversineM(p, point);
    if (!best || offsetM < best.offsetM) {
      best = { alongM: walked + segLen * t, offsetM, point };
    }
    walked += segLen;
  }
  return best;
}
