'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatEta, t, type BusLive } from '@bus/shared';
import { useRiderData } from '@/hooks/useRiderData';
import { useSavedStop } from '@/hooks/useSavedStop';
import { busEtaToStop } from '@/lib/rider';
import { LiveMap, type MapBus } from '@/components/map';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { RiderStates } from './RiderStates';
import { StopCard } from './StopCard';
import { InstallPrompt } from './InstallPrompt';

export function riderMapBus(bus: BusLive, routes: Parameters<typeof busEtaToStop>[1], stopId: string | null, now: Date, tz: string): MapBus {
  const status = t(`status.${bus.status}`).toLowerCase();
  const eta = busEtaToStop(bus, routes, stopId);
  if (eta?.kind === 'eta') {
    const text = formatEta(eta, now, tz);
    return { bus, caption: text, ariaLabel: t('rider.bus.markerLabel', { bus: bus.label, eta: text, status }) };
  }
  return { bus, ariaLabel: t('rider.bus.markerLabelNoEta', { bus: bus.label, status }) };
}

/** Live map (home). App Flow: rider reaches a live ETA in two taps, no login. */
export function RiderHome({ slug }: { slug: string }) {
  const router = useRouter();
  const { net, buses, connection, loaded, now } = useRiderData(slug);
  const { stopId, setStopId } = useSavedStop(slug);
  const [tappedStop, setTappedStop] = useState<string | null>(null);

  const ready = net.state === 'ready' ? net : null;
  // Offline buses are hidden from riders (App Flow); the stop card explains.
  const visible = useMemo(() => buses.filter((b) => b.status !== 'offline'), [buses]);
  if (!ready) return <RiderStates net={net} />;
  const { org, network } = ready;
  const tapped = tappedStop ? network.routes.flatMap((r) => r.stops).find((s) => s.id === tappedStop) : undefined;

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-2 border-b border-border bg-surface px-4 py-3">
        <h1 className="text-lg font-semibold">{t('rider.map.title', { org: org.name })}</h1>
      </header>
      <div className="space-y-2 px-3 pt-2 empty:hidden">
        {connection === 'offline' ? <Banner tone="warning">{t('rider.msg.reconnecting')}</Banner> : null}
        {loaded && buses.length === 0 ? <Banner>{t('rider.msg.noBuses')}</Banner> : null}
      </div>
      <div className="relative min-h-0 flex-1">
        <LiveMap
          routes={network.routes}
          buses={visible.map((b) => riderMapBus(b, network.routes, stopId, now, org.timezone))}
          selectedStopId={stopId}
          onStopClick={setTappedStop}
          onBusClick={(b) => router.push(`/t/${slug}/bus/${b.bus_id}`)}
          label={t('rider.map.label', { org: org.name })}
        />
        {tapped && tapped.id !== stopId ? (
          <div className="absolute inset-x-3 top-3 z-[1000] flex items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 shadow-lg">
            <span className="font-medium">{tapped.name}</span>
            <div className="flex gap-1">
              <Button onClick={() => { setStopId(tapped.id); setTappedStop(null); }}>{t('rider.bus.setStop')}</Button>
              <Button variant="ghost" aria-label={t('common.cancel')} onClick={() => setTappedStop(null)}>✕</Button>
            </div>
          </div>
        ) : null}
      </div>
      <StopCard slug={slug} routes={network.routes} buses={buses} stopId={stopId} now={now} timeZone={org.timezone} loaded={loaded} />
      {stopId ? <InstallPrompt /> : null}
    </div>
  );
}
