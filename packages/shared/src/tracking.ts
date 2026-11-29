import {
  SEND_INTERVAL_MOVING_MS,
  SEND_INTERVAL_STILL_MS,
  STILL_SPEED_KMH,
  MAX_ACCURACY_M,
} from './constants';

/**
 * Send cadence shared by the Expo driver app and the browser fallback:
 * every 5 s while moving, every 30 s when slower than 2 km/h (App Flow).
 */
export function sendIntervalMs(speedMps: number | null | undefined): number {
  if (speedMps == null || speedMps < 0) return SEND_INTERVAL_MOVING_MS;
  return speedMps * 3.6 < STILL_SPEED_KMH ? SEND_INTERVAL_STILL_MS : SEND_INTERVAL_MOVING_MS;
}

export function shouldRecord(
  lastRecordedAtMs: number | null,
  nowMs: number,
  speedMps: number | null | undefined,
): boolean {
  if (lastRecordedAtMs === null) return true;
  // Small tolerance so a fix arriving a few ms early isn't skipped.
  return nowMs - lastRecordedAtMs >= sendIntervalMs(speedMps) - 250;
}

export type GpsQuality = 'good' | 'weak' | 'none';

/** Driver screen GPS dot: green when accurate, amber when the server would drop the point. */
export function gpsQuality(accuracyM: number | null | undefined): GpsQuality {
  if (accuracyM == null) return 'none';
  return accuracyM <= MAX_ACCURACY_M ? 'good' : 'weak';
}
