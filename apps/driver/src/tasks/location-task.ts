import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { shouldRecord, t, type LocationPoint } from '@bus/shared';
import { enqueue, flushQueue } from '@/lib/queue';
import { activeTrip, trackerStatus } from '@/lib/state';

/**
 * Background GPS (PRD R3). Android runs this as a foreground service with a
 * persistent "LIVE" notification, so it keeps going with the screen locked.
 * Must be defined at module scope and imported from the root layout.
 */
export const LOCATION_TASK = 'bus-location-task';

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const trip = activeTrip.get();
  if (!trip) return;

  let { lastRecordedAt } = trackerStatus.get();
  const points: LocationPoint[] = [];
  let lastAccuracy: number | null = null;
  for (const loc of [...data.locations].sort((a, b) => a.timestamp - b.timestamp)) {
    lastAccuracy = loc.coords.accuracy ?? null;
    // Every 5 s while moving, every 30 s when still (shared cadence rule).
    if (!shouldRecord(lastRecordedAt, loc.timestamp, loc.coords.speed)) continue;
    lastRecordedAt = loc.timestamp;
    points.push({
      trip_id: trip.tripId,
      lat: loc.coords.latitude,
      lng: loc.coords.longitude,
      accuracy_m: loc.coords.accuracy ?? null,
      speed_mps: loc.coords.speed !== null && loc.coords.speed >= 0 ? loc.coords.speed : null,
      heading: loc.coords.heading !== null && loc.coords.heading >= 0 ? loc.coords.heading : null,
      recorded_at: new Date(loc.timestamp).toISOString(),
    });
  }
  trackerStatus.update({ lastRecordedAt, lastAccuracy });
  if (points.length === 0) return;
  await enqueue(points);
  await flushQueue();
});

export async function startTracking(routeName: string): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 5_000,
    distanceInterval: 0,
    deferredUpdatesInterval: 5_000,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: t('notif.driver.title'),
      notificationBody: t('notif.driver.body', { route: routeName }),
      notificationColor: '#15803d',
      killServiceOnDestroy: false,
    },
  });
}

export async function stopTracking(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

export function isTracking(): Promise<boolean> {
  return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
}
