'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { UPLOAD_BATCH_SIZE, gpsQuality, shouldRecord, type GpsQuality, type LocationPoint } from '@bus/shared';
import { keys, readLocal, writeLocal } from '@/lib/storage';

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

/**
 * GPS for the browser fallback (PRD R9). Works only while the page is open and
 * the screen is on, which is why the Expo app is the main driver path.
 * Points are queued in localStorage and uploaded in order, up to 100 at a time.
 */
export function useBrowserTracker(client: SupabaseClient, tripId: string | null) {
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [queued, setQueued] = useState(0);
  const [online, setOnline] = useState(true);
  const [quality, setQuality] = useState<GpsQuality>('none');
  const [denied, setDenied] = useState(false);
  const lastRecorded = useRef<number | null>(null);
  const flushing = useRef(false);

  const flush = useCallback(async (): Promise<boolean> => {
    if (flushing.current) return false;
    flushing.current = true;
    try {
      let queue = readLocal<LocationPoint[]>(keys.driverQueue, []);
      while (queue.length > 0) {
        const batch = queue.slice(0, UPLOAD_BATCH_SIZE);
        const { error } = await client.from('locations').insert(batch);
        if (error) {
          // Retry later. RLS refusals (trip not ours any more) are dropped so the queue can't jam.
          if (error.code === '42501') queue = queue.slice(batch.length);
          writeLocal(keys.driverQueue, queue);
          setQueued(queue.length);
          setOnline(error.code === '42501');
          return false;
        }
        queue = queue.slice(batch.length);
        writeLocal(keys.driverQueue, queue);
        setQueued(queue.length);
        setLastSentAt(Date.now());
      }
      setOnline(true);
      return true;
    } catch {
      setOnline(false);
      return false;
    } finally {
      flushing.current = false;
    }
  }, [client]);

  useEffect(() => {
    if (!tripId) return;
    setQueued(readLocal<LocationPoint[]>(keys.driverQueue, []).length);
    if (!('geolocation' in navigator)) {
      setDenied(true);
      return;
    }

    let wakeLock: WakeLockSentinelLike | null = null;
    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } };
        wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
      } catch {
        wakeLock = null;
      }
    };
    void requestWakeLock();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVisible);

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setDenied(false);
        setQuality(gpsQuality(pos.coords.accuracy));
        const now = pos.timestamp || Date.now();
        if (!shouldRecord(lastRecorded.current, now, pos.coords.speed)) return;
        lastRecorded.current = now;
        const point: LocationPoint = {
          trip_id: tripId,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy ?? null,
          speed_mps: pos.coords.speed ?? null,
          heading: pos.coords.heading ?? null,
          recorded_at: new Date(now).toISOString(),
        };
        const queue = readLocal<LocationPoint[]>(keys.driverQueue, []);
        queue.push(point);
        writeLocal(keys.driverQueue, queue);
        setQueued(queue.length);
        void flush();
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setDenied(true);
        setQuality('none');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );

    const retry = window.setInterval(() => void flush(), 15_000);
    const onOnline = () => void flush();
    window.addEventListener('online', onOnline);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(retry);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      void wakeLock?.release().catch(() => undefined);
    };
  }, [tripId, flush]);

  return { lastSentAt, queued, online, quality, denied, flush };
}
