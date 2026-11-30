import { useEffect, useRef, useState } from 'react';
import { View, Text } from 'react-native';
import { router } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { formatAgo, formatDuration, gpsQuality, t } from '@bus/shared';
import { supabase } from '@/lib/supabase';
import { flushQueue, queuedCount } from '@/lib/queue';
import { activeTrip, trackerStatus, type ActiveTrip } from '@/lib/state';
import { isTracking, startTracking, stopTracking } from '@/tasks/location-task';
import { Body, HoldToStop, Notice, Screen, useColors } from '@/components/ui';

/** Trip live (App Flow): big LIVE, route, elapsed, last sent, GPS dot, hold to STOP. */
export default function TripLive() {
  const c = useColors();
  const [trip] = useState<ActiveTrip | null>(() => activeTrip.get());
  const [now, setNow] = useState(Date.now());
  const [queued, setQueued] = useState(0);
  const [online, setOnline] = useState(true);
  const [backOnline, setBackOnline] = useState(false);
  const wasOffline = useRef(false);
  const ending = useRef(false);

  async function finish(note: 'auto' | 'admin' | null) {
    if (!trip || ending.current) return;
    ending.current = true;
    await stopTracking();
    await flushQueue();
    if (note === null) await supabase.rpc('end_trip', { p_trip: trip.tripId });
    activeTrip.set(null);
    router.replace({ pathname: '/summary', params: { tripId: trip.tripId, note: note ?? '' } });
  }

  useEffect(() => {
    if (!trip) {
      router.replace('/choose');
      return;
    }
    // If the OS killed the service, bring it back (the notification restarts tracking).
    void isTracking().then((on) => (on ? undefined : startTracking(trip.routeName)));
    const tick = setInterval(() => {
      setNow(Date.now());
      void queuedCount().then(setQueued);
    }, 1000);
    // Notice auto-end (20 min at the last stop) and admin force-end.
    const poll = setInterval(async () => {
      const { data } = await supabase.from('trips').select('status').eq('id', trip.tripId).maybeSingle();
      const status = (data as { status?: string } | null)?.status;
      if (status === 'auto_ended') void finish('auto');
      if (status === 'force_ended') void finish('admin');
    }, 30_000);
    const unsubscribe = NetInfo.addEventListener((s) => {
      const isOnline = Boolean(s.isConnected && s.isInternetReachable !== false);
      setOnline(isOnline);
      if (!isOnline) wasOffline.current = true;
      if (isOnline && wasOffline.current) {
        wasOffline.current = false;
        void flushQueue().then((r) => {
          if (r.ok) {
            setBackOnline(true);
            setTimeout(() => setBackOnline(false), 8000);
          }
        });
      }
    });
    return () => {
      clearInterval(tick);
      clearInterval(poll);
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once for this trip
  }, [trip]);

  if (!trip) return null;
  const status = trackerStatus.get();
  const quality = gpsQuality(status.lastAccuracy);
  const elapsed = formatDuration((now - new Date(trip.startedAt).getTime()) / 1000);
  const dotColour = quality === 'good' ? c.live : quality === 'weak' ? c.warn : c.muted;

  return (
    <Screen>
      <View accessibilityRole="header" style={{ backgroundColor: c.live, borderRadius: 20, padding: 24, alignItems: 'center', gap: 8 }}>
        <Text style={{ color: c.onLive, fontSize: 48, fontWeight: '900', letterSpacing: 2 }}>{t('driver.trip.live')}</Text>
        <Text style={{ color: c.onLive, fontSize: 22, textAlign: 'center' }}>{t('driver.trip.subtitle', { route: trip.routeName, elapsed })}</Text>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: dotColour }} />
        <Body>{quality === 'weak' ? t('driver.msg.weakGps') : quality === 'good' ? t('driver.trip.gpsGood') : t('driver.trip.notSentYet')}</Body>
      </View>
      <Body>{status.lastSentAt ? t('driver.trip.lastSent', { ago: formatAgo((now - status.lastSentAt) / 1000) }) : t('driver.trip.notSentYet')}</Body>

      {!online || (status.lastError === 'offline' && queued > 0) ? (
        <Notice tone="warning">{t('driver.msg.noSignal', { n: queued })}</Notice>
      ) : null}
      {backOnline ? <Notice>{t('driver.msg.backOnline')}</Notice> : null}

      <View style={{ flex: 1 }} />
      <HoldToStop onHeld={() => void finish(null)} />
    </Screen>
  );
}
