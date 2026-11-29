/**
 * Every number the PRD, App Flow and Backend Schema docs agree on lives here,
 * so the web app, driver app and SQL stay in step. If you change one, change
 * the matching value in supabase/migrations (search for the constant name).
 */

/** Driver app: send a point every 5 s while moving (PRD R3). */
export const SEND_INTERVAL_MOVING_MS = 5_000;
/** Driver app: send a point every 30 s while stopped (PRD R3). */
export const SEND_INTERVAL_STILL_MS = 30_000;
/** Below this speed the bus counts as stopped for send cadence (App Flow). */
export const STILL_SPEED_KMH = 2;
/** Max points per upload batch from the offline queue (Backend Schema). */
export const UPLOAD_BATCH_SIZE = 100;

/** No update for this long → "Delayed" (PRD R4). SQL: bus_live view. */
export const DELAYED_AFTER_S = 60;
/** No update for this long → "Offline", hidden from riders (PRD R4). */
export const OFFLINE_AFTER_S = 300;

/** Drop GPS points with accuracy worse than this (PRD edge cases). */
export const MAX_ACCURACY_M = 50;
/** Drop GPS points implying more than this speed (PRD edge cases). */
export const MAX_SPEED_KMH = 120;

/** ETA speed floor: under this, use the route's typical speed (PRD ETA rule 3). */
export const ETA_MIN_SPEED_KMH = 10;
/** Default typical speed for a route (Backend Schema routes.typical_speed_kmh). */
export const DEFAULT_TYPICAL_SPEED_KMH = 20;
/** Under this many seconds, show "Arriving" instead of a number (PRD ETA rule 4). */
export const ARRIVING_UNDER_S = 60;
/** Over this many minutes, show a clock time instead (Content Guidelines). */
export const CLOCK_TIME_OVER_MIN = 60;

/** More than this far from the route line … (PRD edge cases) */
export const OFF_ROUTE_DISTANCE_M = 200;
/** … for this long → "Off route", ETA hidden. */
export const OFF_ROUTE_AFTER_S = 120;
/** A bus within this distance (along the route) of a stop counts as arrived. */
export const ARRIVAL_RADIUS_M = 30;
/** Admin editor warns when a stop is further than this from the route line. */
export const STOP_FAR_FROM_ROUTE_M = 100;

/** Near-stop alert lead times a rider can pick (Content Guidelines). */
export const ALERT_LEAD_OPTIONS_MIN = [3, 5, 10] as const;
export type AlertLeadMin = (typeof ALERT_LEAD_OPTIONS_MIN)[number];
export const DEFAULT_ALERT_LEAD_MIN: AlertLeadMin = 5;

/** Rider polling fallback when real-time is unavailable (Tech Stack). */
export const POLL_FALLBACK_MS = 10_000;

/** Driver PIN length (App Flow). */
export const PIN_LENGTH = 4;
/** Max characters for labels (Content Guidelines, enforced in SQL too). */
export const BUS_LABEL_MAX = 12;
export const ROUTE_NAME_MAX = 24;

/** Real-time topic for one route's positions. Must match apply_location() in SQL. */
export const routeTopic = (routeId: string) => `route:${routeId}`;
