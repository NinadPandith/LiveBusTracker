'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import {
  POLL_FALLBACK_MS,
  applyPosition,
  refreshStatus,
  routeTopic,
  type BusLive,
  type PositionBroadcast,
  type TripEndedBroadcast,
} from '@bus/shared';
import { useVisible } from './useVisible';
import { useNow } from './useNow';

/** How long to wait for real-time before falling back to polling. */
const REALTIME_JOIN_TIMEOUT_MS = 8_000;

export type Connection = 'connecting' | 'live' | 'polling' | 'offline';

interface Options {
  client: SupabaseClient;
  orgId: string | null;
  routeIds: string[];
  /** 'bus_live' for riders; 'fleet_live' adds driver names for admins. */
  view?: 'bus_live' | 'fleet_live';
}

/**
 * Live bus positions for an org: initial read of the view, then one private
 * real-time channel per route (Backend Schema). Falls back to polling every
 * 10 s when real-time is unavailable, and disconnects while the tab is hidden
 * so idle tabs don't use a real-time slot (Tech Stack free tier).
 */
export function useLiveBuses<T extends BusLive = BusLive>({ client, orgId, routeIds, view = 'bus_live' }: Options) {
  const [buses, setBuses] = useState<Map<string, T>>(new Map());
  const [connection, setConnection] = useState<Connection>('connecting');
  const [loaded, setLoaded] = useState(false);
  const visible = useVisible();
  const now = useNow(5000);
  const channelsRef = useRef<RealtimeChannel[]>([]);
  const routeKey = routeIds.slice().sort().join(',');

  const fetchAll = useCallback(async (): Promise<boolean> => {
    if (!orgId) return false;
    const { data, error } = await client.from(view).select('*').eq('org_id', orgId);
    if (error || !data) return false;
    setBuses(new Map((data as T[]).map((row) => [row.trip_id, row])));
    setLoaded(true);
    return true;
  }, [client, orgId, view]);

  const fetchOne = useCallback(
    async (tripId: string) => {
      const { data } = await client.from(view).select('*').eq('trip_id', tripId).maybeSingle();
      if (data) setBuses((prev) => new Map(prev).set(tripId, data as T));
    },
    [client, view],
  );

  // Real-time subscription while visible.
  useEffect(() => {
    if (!orgId || !visible) return;
    let polling: number | null = null;
    let disposed = false;

    const startPolling = () => {
      if (polling !== null || disposed) return;
      setConnection('polling');
      polling = window.setInterval(async () => {
        const ok = await fetchAll();
        setConnection(ok ? 'polling' : 'offline');
      }, POLL_FALLBACK_MS);
    };

    void fetchAll().then((ok) => {
      if (!ok && !disposed) setConnection('offline');
    });

    const ids = routeKey ? routeKey.split(',') : [];
    if (ids.length === 0) {
      setConnection('live');
      return;
    }
    // Real-time can fail without ever reporting an error (socket refused,
    // server restarting), so poll if the channels aren't all joined in time.
    const joined = new Set<string>();
    const joinTimeout = window.setTimeout(() => {
      if (joined.size < ids.length) startPolling();
    }, REALTIME_JOIN_TIMEOUT_MS);
    channelsRef.current = ids.map((routeId) =>
      client
        .channel(routeTopic(routeId), { config: { private: true } })
        .on('broadcast', { event: 'position' }, ({ payload }) => {
          const p = payload as PositionBroadcast;
          setBuses((prev) => {
            const existing = prev.get(p.trip_id);
            if (!existing) {
              void fetchOne(p.trip_id);
              return prev;
            }
            return new Map(prev).set(p.trip_id, applyPosition(existing, p) as T);
          });
        })
        .on('broadcast', { event: 'trip_ended' }, ({ payload }) => {
          const p = payload as TripEndedBroadcast;
          setBuses((prev) => {
            if (!prev.has(p.trip_id)) return prev;
            const next = new Map(prev);
            next.delete(p.trip_id);
            return next;
          });
        })
        .subscribe((status) => {
          if (disposed) return;
          if (status === 'SUBSCRIBED') {
            joined.add(routeId);
            if (joined.size === ids.length) {
              if (polling !== null) {
                window.clearInterval(polling);
                polling = null;
              }
              setConnection('live');
              void fetchAll(); // catch anything sent before we joined
            }
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            joined.delete(routeId);
            startPolling();
          }
        }),
    );

    return () => {
      disposed = true;
      window.clearTimeout(joinTimeout);
      if (polling !== null) window.clearInterval(polling);
      for (const ch of channelsRef.current) void client.removeChannel(ch);
      channelsRef.current = [];
    };
  }, [client, orgId, routeKey, visible, fetchAll, fetchOne]);

  // Browser came back online: refresh at once.
  useEffect(() => {
    const onOnline = () => void fetchAll();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [fetchAll]);

  const list = useMemo(
    () => Array.from(buses.values()).map((row) => refreshStatus(row, now) as T),
    [buses, now],
  );

  return { buses: list, connection, loaded, refresh: fetchAll, now };
}
