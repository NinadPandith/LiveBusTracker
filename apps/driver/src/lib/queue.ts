import * as SQLite from 'expo-sqlite';
import { UPLOAD_BATCH_SIZE, type LocationPoint } from '@bus/shared';
import { supabase } from './supabase';
import { trackerStatus } from './state';

/**
 * Offline queue (Tech Stack: expo-sqlite). Every point is written here first,
 * then uploaded in order in batches of up to 100, so a tunnel or a dead zone
 * never loses points and the trip history has no gaps.
 */
let db: SQLite.SQLiteDatabase | null = null;

async function open(): Promise<SQLite.SQLiteDatabase> {
  if (db) return db;
  db = await SQLite.openDatabaseAsync('driver-queue.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trip_id TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      accuracy_m REAL,
      speed_mps REAL,
      heading REAL,
      recorded_at TEXT NOT NULL
    );
  `);
  return db;
}

export async function enqueue(points: LocationPoint[]): Promise<void> {
  if (points.length === 0) return;
  const d = await open();
  await d.withTransactionAsync(async () => {
    for (const p of points) {
      await d.runAsync(
        'INSERT INTO queue (trip_id, lat, lng, accuracy_m, speed_mps, heading, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        p.trip_id, p.lat, p.lng, p.accuracy_m, p.speed_mps, p.heading, p.recorded_at,
      );
    }
  });
}

export async function queuedCount(): Promise<number> {
  const d = await open();
  const row = await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM queue');
  return row?.n ?? 0;
}

let flushing: Promise<FlushResult> | null = null;

export interface FlushResult {
  uploaded: number;
  remaining: number;
  ok: boolean;
}

/** Upload everything queued, oldest first. Safe to call often; runs one at a time. */
export function flushQueue(): Promise<FlushResult> {
  flushing ??= doFlush().finally(() => {
    flushing = null;
  });
  return flushing;
}

async function doFlush(): Promise<FlushResult> {
  const d = await open();
  let uploaded = 0;
  // getSession() refreshes an expired access token, which matters when the
  // background task wakes after the app has been closed for an hour.
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    trackerStatus.update({ lastError: 'auth' });
    return { uploaded, remaining: await queuedCount(), ok: false };
  }
  for (;;) {
    const rows = await d.getAllAsync<LocationPoint & { id: number }>(
      'SELECT * FROM queue ORDER BY recorded_at, id LIMIT ?',
      UPLOAD_BATCH_SIZE,
    );
    if (rows.length === 0) break;
    const batch: LocationPoint[] = rows.map(({ id: _id, ...p }) => p);
    let error: { code?: string; message: string } | null = null;
    try {
      ({ error } = await supabase.from('locations').insert(batch));
    } catch (e) {
      error = { message: (e as Error).message };
    }
    if (error) {
      // 42501 = RLS refused (trip ended by admin, driver deactivated): drop the
      // batch so it can't block the queue forever. Anything else: retry later.
      if (error.code === '42501') {
        await d.runAsync('DELETE FROM queue WHERE id IN (' + rows.map(() => '?').join(',') + ')', ...rows.map((r) => r.id));
        continue;
      }
      trackerStatus.update({ lastError: 'offline' });
      return { uploaded, remaining: await queuedCount(), ok: false };
    }
    await d.runAsync('DELETE FROM queue WHERE id IN (' + rows.map(() => '?').join(',') + ')', ...rows.map((r) => r.id));
    uploaded += rows.length;
    trackerStatus.update({ lastSentAt: Date.now(), lastError: null });
  }
  return { uploaded, remaining: 0, ok: true };
}
