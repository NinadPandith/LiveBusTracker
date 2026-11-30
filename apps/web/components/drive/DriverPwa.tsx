'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  PIN_LENGTH,
  ageSeconds,
  formatAgo,
  formatDistance,
  formatDuration,
  normaliseIndianPhone,
  t,
  type DriverBoard,
  type DriverLoginResponse,
  type TripSummary,
} from '@bus/shared';
import { callFunction, getDriverSupabase, supabaseConfigured } from '@/lib/supabase';
import { keys, readLocal, writeLocal } from '@/lib/storage';
import { useNow } from '@/hooks/useNow';
import { Button } from '@/components/ui/Button';
import { Field, SelectField } from '@/components/ui/Field';
import { Banner } from '@/components/ui/Banner';
import { LoadingScreen } from '@/components/ui/Skeleton';
import { HoldButton } from './HoldButton';
import { useBrowserTracker } from './useBrowserTracker';

type Screen =
  | { name: 'loading' }
  | { name: 'login' }
  | { name: 'choose'; board: DriverBoard }
  | { name: 'trip'; board: DriverBoard; tripId: string; routeName: string; startedAt: string }
  | { name: 'summary'; summary: TripSummary; note: string | null };

/** Browser fallback for drivers who can't install the app (PRD R9). Same backend calls as the Expo app. */
export function DriverPwa() {
  const supabase = getDriverSupabase();
  const [screen, setScreen] = useState<Screen>({ name: 'loading' });

  const loadBoard = useCallback(async () => {
    const { data, error } = await supabase.rpc('driver_board');
    if (error || !data) {
      setScreen({ name: 'login' });
      return;
    }
    const board = data as DriverBoard;
    if (board.live_trip) {
      const route = board.routes.find((r) => r.id === board.live_trip!.route_id);
      setScreen({ name: 'trip', board, tripId: board.live_trip.id, routeName: route?.name ?? '', startedAt: board.live_trip.started_at });
    } else {
      setScreen({ name: 'choose', board });
    }
  }, [supabase]);

  useEffect(() => {
    if (!supabaseConfigured) return;
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void loadBoard();
      else setScreen({ name: 'login' });
    });
  }, [supabase, loadBoard]);

  if (!supabaseConfigured) return <main className="p-6"><Banner tone="error">Supabase is not configured.</Banner></main>;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-4 text-xl">
      {screen.name === 'loading' ? <LoadingScreen label={t('common.loading')} /> : null}
      {screen.name === 'login' ? <Login onSignedIn={loadBoard} /> : null}
      {screen.name === 'choose' ? (
        <Choose
          board={screen.board}
          onStarted={(tripId, routeName) =>
            setScreen({ name: 'trip', board: screen.board, tripId, routeName, startedAt: new Date().toISOString() })
          }
          onSignOut={async () => {
            await supabase.auth.signOut();
            setScreen({ name: 'login' });
          }}
        />
      ) : null}
      {screen.name === 'trip' ? (
        <TripLive
          tripId={screen.tripId}
          routeName={screen.routeName}
          startedAt={screen.startedAt}
          onEnded={(summary, note) => setScreen({ name: 'summary', summary, note })}
        />
      ) : null}
      {screen.name === 'summary' ? <Summary summary={screen.summary} note={screen.note} onDone={loadBoard} /> : null}
    </main>
  );
}

function Login({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const normalised = normaliseIndianPhone(phone);
    if (!normalised) return setError(t('admin.msg.phoneFormat'));
    setBusy(true);
    setError(null);
    try {
      const { data } = await callFunction<DriverLoginResponse>('driver-login', { body: { phone: normalised, pin } });
      if (data && 'access_token' in data) {
        await getDriverSupabase().auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
        await onSignedIn();
        return;
      }
      if (data && 'error' in data) {
        if (data.error === 'wrong_pin') setError(t('driver.msg.wrongPin', { n: data.tries_left }));
        else if (data.error === 'locked') setError(t('driver.msg.locked'));
        else if (data.error === 'not_registered') setError(t('driver.msg.notRegistered'));
        else setError(t('driver.msg.network'));
      } else setError(t('driver.msg.network'));
    } catch {
      setError(t('driver.msg.network'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-1 flex-col justify-center gap-4" onSubmit={submit}>
      <h1 className="text-2xl font-bold">{t('driver.pwa.title')}</h1>
      <Field label={t('driver.login.phone')} inputMode="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} />
      <Field
        label={t('driver.login.pin')}
        inputMode="numeric"
        pattern={`[0-9]{${PIN_LENGTH}}`}
        maxLength={PIN_LENGTH}
        type="password"
        autoComplete="one-time-code"
        required
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
      />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button type="submit" className="min-h-16 text-xl" disabled={busy}>{t('driver.login.button')}</Button>
      <p className="text-base text-muted">{t('driver.pwa.useApp')}</p>
    </form>
  );
}

function Choose({ board, onStarted, onSignOut }: { board: DriverBoard; onStarted: (tripId: string, routeName: string) => void; onSignOut: () => void }) {
  const last = readLocal<{ busId?: string; routeId?: string }>(keys.driverLast, {});
  const firstBus = board.buses.find((b) => b.id === last.busId) ?? board.buses[0];
  const [busId, setBusId] = useState(firstBus?.id ?? '');
  const [routeId, setRouteId] = useState(last.routeId ?? firstBus?.default_route_id ?? board.routes[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bus = board.buses.find((b) => b.id === busId);
  const takenByOther = bus?.live_trip_id && !bus.live_is_mine ? bus : null;

  async function start() {
    setBusy(true);
    setError(null);
    const { data, error: rpcError } = await getDriverSupabase().rpc('start_trip', { p_bus: busId, p_route: routeId });
    setBusy(false);
    if (rpcError) {
      if (rpcError.message.includes('bus_live')) {
        let detail: { bus?: string; driver?: string } = {};
        try {
          detail = JSON.parse(rpcError.details ?? '{}') as typeof detail;
        } catch {
          // keep defaults
        }
        return setError(t('driver.choose.busLive', { bus: detail.bus ?? bus?.label ?? '', driver: detail.driver ?? '' }));
      }
      return setError(t('driver.msg.network'));
    }
    writeLocal(keys.driverLast, { busId, routeId });
    onStarted((data as { id: string }).id, board.routes.find((r) => r.id === routeId)?.name ?? '');
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('driver.choose.title')}</h1>
        <Button variant="ghost" onClick={onSignOut}>{t('driver.pwa.signOut')}</Button>
      </div>
      <p className="text-base text-muted">{board.driver.name} · {board.org.name}</p>
      {board.buses.length === 0 ? <Banner>{t('driver.choose.noBuses')}</Banner> : null}
      {board.routes.length === 0 ? <Banner>{t('driver.choose.noRoutes')}</Banner> : null}
      <SelectField
        label={t('driver.choose.bus')}
        value={busId}
        onChange={(e) => {
          setBusId(e.target.value);
          const b = board.buses.find((x) => x.id === e.target.value);
          if (b?.default_route_id) setRouteId(b.default_route_id);
        }}
      >
        {board.buses.map((b) => (
          <option key={b.id} value={b.id}>{b.label}</option>
        ))}
      </SelectField>
      <SelectField label={t('driver.choose.route')} value={routeId} onChange={(e) => setRouteId(e.target.value)}>
        {board.routes.map((r) => (
          <option key={r.id} value={r.id}>{r.name}</option>
        ))}
      </SelectField>
      {takenByOther ? <Banner tone="warning">{t('driver.choose.busLive', { bus: takenByOther.label, driver: takenByOther.live_driver_name ?? '' })}</Banner> : null}
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button className="min-h-20 bg-live text-2xl font-bold" disabled={busy || !busId || !routeId || Boolean(takenByOther)} onClick={() => void start()}>
        {t('driver.choose.start')}
      </Button>
      <p className="text-base text-muted">{t('driver.pwa.keepOpen')}</p>
    </div>
  );
}

function TripLive({ tripId, routeName, startedAt, onEnded }: { tripId: string; routeName: string; startedAt: string; onEnded: (s: TripSummary, note: string | null) => void }) {
  const supabase = getDriverSupabase();
  const now = useNow(1000);
  const tracker = useBrowserTracker(supabase, tripId);

  const finish = useCallback(
    async (note: string | null) => {
      const { data } = await supabase.rpc('trip_summary', { p_trip: tripId });
      if (data) onEnded(data as TripSummary, note);
    },
    [supabase, tripId, onEnded],
  );

  // Notice auto-end and admin force-end.
  useEffect(() => {
    const id = window.setInterval(async () => {
      const { data } = await supabase.from('trips').select('status').eq('id', tripId).maybeSingle();
      const status = (data as { status?: string } | null)?.status;
      if (status === 'auto_ended') void finish(t('driver.msg.autoEnded'));
      else if (status === 'force_ended') void finish(t('driver.msg.endedByAdmin'));
    }, 30_000);
    return () => window.clearInterval(id);
  }, [supabase, tripId, finish]);

  async function stop() {
    await tracker.flush();
    await supabase.rpc('end_trip', { p_trip: tripId });
    await finish(null);
  }

  const elapsed = formatDuration(ageSeconds(startedAt, now));
  const dot = tracker.quality === 'good' ? 'bg-live' : tracker.quality === 'weak' ? 'bg-delayed' : 'bg-offline';

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="rounded-2xl bg-live p-6 text-center text-white dark:text-bg">
        <p className="text-4xl font-black tracking-wide">{t('driver.trip.live')}</p>
        <p className="mt-2 text-xl">{t('driver.trip.subtitle', { route: routeName, elapsed })}</p>
      </div>
      <p className="flex items-center gap-2">
        <span aria-hidden="true" className={`inline-block h-4 w-4 rounded-full ${dot}`} />
        {tracker.quality === 'weak' ? t('driver.msg.weakGps') : tracker.quality === 'good' ? t('driver.trip.gpsGood') : t('driver.trip.notSentYet')}
      </p>
      <p>{tracker.lastSentAt ? t('driver.trip.lastSent', { ago: formatAgo((now.getTime() - tracker.lastSentAt) / 1000) }) : t('driver.trip.notSentYet')}</p>
      {tracker.denied ? <Banner tone="error">{t('driver.pwa.locationDenied')}</Banner> : null}
      {!tracker.online ? <Banner tone="warning">{t('driver.msg.noSignal', { n: tracker.queued })}</Banner> : null}
      {tracker.online && tracker.queued > 0 ? <p className="text-base text-muted">{t('driver.pwa.queued', { n: tracker.queued })}</p> : null}
      <Banner>{t('driver.pwa.keepOpen')}</Banner>
      <div className="mt-auto">
        <HoldButton onHeld={() => void stop()} />
      </div>
    </div>
  );
}

function Summary({ summary, note, onDone }: { summary: TripSummary; note: string | null; onDone: () => void }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-4">
      <h1 className="text-3xl font-bold">{t('driver.summary.title')}</h1>
      {note ? <Banner>{note}</Banner> : null}
      <p className="text-2xl">
        {t('driver.summary.body', {
          duration: formatDuration(summary.duration_s),
          distance: formatDistance(Number(summary.distance_m)),
          stops: summary.stops_passed,
        })}
      </p>
      <p>{summary.gaps > 0 ? t('driver.summary.gaps', { n: summary.gaps }) : t('driver.summary.noGaps')}</p>
      <Button className="min-h-16 text-xl" onClick={onDone}>{t('driver.summary.done')}</Button>
    </div>
  );
}
