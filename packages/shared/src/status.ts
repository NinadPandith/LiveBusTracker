import { DELAYED_AFTER_S, OFFLINE_AFTER_S } from './constants';

export type BusStatus = 'live' | 'delayed' | 'offline';

/** Status from the age of the last update (PRD R4). Mirrors the bus_live view. */
export function statusFromAge(ageSeconds: number): BusStatus {
  if (ageSeconds < DELAYED_AFTER_S) return 'live';
  if (ageSeconds < OFFLINE_AFTER_S) return 'delayed';
  return 'offline';
}

export function ageSeconds(isoTime: string, now: Date = new Date()): number {
  return Math.max(0, (now.getTime() - new Date(isoTime).getTime()) / 1000);
}
