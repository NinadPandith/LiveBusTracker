import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { t, type DriverBoard, type Trip } from '@bus/shared';
import { supabase } from '@/lib/supabase';
import { activeTrip, lastChoice, trackerStatus } from '@/lib/state';
import { startTracking } from '@/tasks/location-task';
import { BigButton, Body, Choice, Notice, Screen, Title } from '@/components/ui';

/** Choose bus + route (App Flow): last choice preselected, one big START. */
export default function Choose() {
  const [board, setBoard] = useState<DriverBoard | null>(null);
  const [busId, setBusId] = useState<string | null>(null);
  const [routeId, setRouteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc('driver_board');
    if (rpcError || !data) {
      if (rpcError?.code === '42501') {
        await supabase.auth.signOut();
        router.replace('/login');
        return;
      }
      setError(t('driver.msg.network'));
      return;
    }
    const b = data as DriverBoard;
    setBoard(b);
    const last = lastChoice.get();
    const bus = b.buses.find((x) => x.id === last.busId) ?? b.buses[0];
    setBusId(bus?.id ?? null);
    setRouteId(last.routeId && b.routes.some((r) => r.id === last.routeId) ? last.routeId : (bus?.default_route_id ?? b.routes[0]?.id ?? null));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function start() {
    if (!busId || !routeId || !board) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc('start_trip', { p_bus: busId, p_route: routeId });
    if (rpcError) {
      setBusy(false);
      if (rpcError.message.includes('bus_live')) {
        let detail: { bus?: string; driver?: string } = {};
        try {
          detail = JSON.parse(rpcError.details ?? '{}') as typeof detail;
        } catch {
          // keep defaults
        }
        return setError(t('driver.choose.busLive', { bus: detail.bus ?? '', driver: detail.driver ?? '' }));
      }
      return setError(t('driver.msg.network'));
    }
    const trip = data as Trip;
    const routeName = board.routes.find((r) => r.id === routeId)?.name ?? '';
    lastChoice.set({ busId, routeId });
    trackerStatus.reset();
    activeTrip.set({ tripId: trip.id, routeName, startedAt: trip.started_at });
    try {
      await startTracking(routeName);
    } catch {
      setBusy(false);
      return setError(t('driver.msg.whileUsingOnly'));
    }
    setBusy(false);
    router.replace('/trip');
  }

  if (!board) {
    return (
      <Screen>
        {error ? <Notice tone="error">{error}</Notice> : <ActivityIndicator size="large" style={{ flex: 1 }} />}
        {error ? <BigButton label={t('common.retry')} onPress={() => void load()} /> : null}
      </Screen>
    );
  }

  const selectedBus = board.buses.find((b) => b.id === busId);
  const takenBy = selectedBus?.live_trip_id && !selectedBus.live_is_mine ? selectedBus : null;

  return (
    <Screen scroll>
      <Title>{t('driver.choose.title')}</Title>
      <Body muted>{`${board.driver.name} · ${board.org.name}`}</Body>

      <Body>{t('driver.choose.bus')}</Body>
      {board.buses.length === 0 ? <Notice>{t('driver.choose.noBuses')}</Notice> : null}
      <View style={{ gap: 10 }} accessibilityRole="radiogroup">
        {board.buses.map((b) => (
          <Choice
            key={b.id}
            label={b.label}
            detail={b.live_trip_id && !b.live_is_mine ? t('driver.choose.busLive', { bus: b.label, driver: b.live_driver_name ?? '' }) : (b.plate_number ?? undefined)}
            selected={b.id === busId}
            onPress={() => {
              setBusId(b.id);
              if (b.default_route_id) setRouteId(b.default_route_id);
            }}
          />
        ))}
      </View>

      <Body>{t('driver.choose.route')}</Body>
      {board.routes.length === 0 ? <Notice>{t('driver.choose.noRoutes')}</Notice> : null}
      <View style={{ gap: 10 }} accessibilityRole="radiogroup">
        {board.routes.map((r) => (
          <Choice key={r.id} label={r.name} selected={r.id === routeId} onPress={() => setRouteId(r.id)} />
        ))}
      </View>

      {takenBy ? <Notice tone="warning">{t('driver.choose.busLive', { bus: takenBy.label, driver: takenBy.live_driver_name ?? '' })}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <BigButton label={t('driver.choose.start')} variant="live" busy={busy} disabled={!busId || !routeId || Boolean(takenBy)} onPress={() => void start()} />
      <BigButton
        label={t('driver.pwa.signOut')}
        variant="secondary"
        onPress={() => {
          void supabase.auth.signOut().then(() => router.replace('/login'));
        }}
      />
    </Screen>
  );
}
