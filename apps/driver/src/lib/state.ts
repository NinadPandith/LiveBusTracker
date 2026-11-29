import 'expo-sqlite/localStorage/install';

/**
 * Small persisted state shared between the UI and the background location
 * task, which can run in a separate JS context after the app is killed.
 */
export interface ActiveTrip {
  tripId: string;
  routeName: string;
  startedAt: string;
}

export interface TrackerStatus {
  lastRecordedAt: number | null;
  lastSentAt: number | null;
  lastAccuracy: number | null;
  lastError: 'offline' | 'auth' | null;
}

const KEYS = {
  trip: 'driver.activeTrip',
  status: 'driver.status',
  last: 'driver.lastChoice',
} as const;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
}

export const activeTrip = {
  get: () => read<ActiveTrip | null>(KEYS.trip, null),
  set: (trip: ActiveTrip | null) => write(KEYS.trip, trip),
};

const emptyStatus: TrackerStatus = { lastRecordedAt: null, lastSentAt: null, lastAccuracy: null, lastError: null };

export const trackerStatus = {
  get: () => read<TrackerStatus>(KEYS.status, emptyStatus),
  update: (patch: Partial<TrackerStatus>) => write(KEYS.status, { ...read(KEYS.status, emptyStatus), ...patch }),
  reset: () => write(KEYS.status, emptyStatus),
};

export const lastChoice = {
  get: () => read<{ busId?: string; routeId?: string }>(KEYS.last, {}),
  set: (v: { busId: string; routeId: string }) => write(KEYS.last, v),
};
