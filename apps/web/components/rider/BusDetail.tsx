'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ageSeconds, formatAgo, formatEta, t } from '@bus/shared';
import { useRiderData } from '@/hooks/useRiderData';
import { useSavedStop } from '@/hooks/useSavedStop';
import { busEtaToStop, etasForStop } from '@/lib/rider';
import { LiveMap } from '@/components/map';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { StatusBadge, badgeStatus } from '@/components/ui/StatusBadge';
import { RiderStates } from './RiderStates';
import { AlertSettings } from './AlertSettings';
import { riderMapBus } from './RiderHome';

/** Bus detail + ETA (App Flow): status, minutes to my stop, last update, alert, follow. */
export function BusDetail({ slug, busId }: { slug: string; busId: string }) {
  const { net, buses, connection, loaded, now } = useRiderData(slug);
  const { stopId } = useSavedStop(slug);
  const [follow, setFollow] = useState(true);
  const [showAlert, setShowAlert] = useState(false);
  const bus = useMemo(() => buses.find((b) => b.bus_id === busId), [buses, busId]);

  if (net.state !== 'ready') return <RiderStates net={net} />;
  const { org, network } = net;
  const back = (
    <Link href={`/t/${slug}`} className="inline-flex min-h-11 items-center rounded-lg px-2 text-primary">
      ← {t('rider.bus.backToMap')}
    </Link>
  );

  if (!bus) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-3 p-4">
        {back}
        {loaded ? <p className="text-lg">{t('rider.bus.notFound')}</p> : null}
      </main>
    );
  }

  const route = network.routes.find((r) => r.id === bus.route_id);
  const stop = stopId ? route?.stops.find((s) => s.id === stopId) : undefined;
  const eta = busEtaToStop(bus, network.routes, stopId);
  const ago = formatAgo(ageSeconds(bus.updated_at, now));

  let etaLine: string;
  const savedStopName = stopId ? network.routes.flatMap((r) => r.stops).find((s) => s.id === stopId)?.name : undefined;
  if (!stop) etaLine = savedStopName ? t('rider.bus.notOnRoute', { bus: bus.label, stop: savedStopName }) : t('rider.bus.noStop');
  else if (eta?.kind === 'eta') {
    etaLine = eta.arriving ? t('rider.bus.etaLineArriving', { stop: stop.name }) : t('rider.bus.etaLine', { eta: formatEta(eta, now, org.timezone), stop: stop.name });
  } else if (eta?.kind === 'off_route') etaLine = t('rider.status.offRoute', { bus: bus.label });
  else if (eta?.kind === 'offline') etaLine = t('rider.status.offline', { bus: bus.label });
  else {
    // Passed my stop: show the next bus instead.
    const others = buses.filter((b) => b.trip_id !== bus.trip_id);
    const next = etasForStop(network.routes, others, stop.id, now, org.timezone).find((e) => e.route.id === bus.route_id)?.next;
    etaLine = next
      ? t('rider.status.passed', { bus: bus.label, next: next.bus.label, eta: next.text })
      : t('rider.status.passedNoNext', { bus: bus.label });
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-border bg-surface px-2 py-1">{back}</header>
      {connection === 'offline' ? <div className="px-3 pt-2"><Banner tone="warning">{t('rider.msg.reconnecting')}</Banner></div> : null}
      <div className="min-h-0 flex-1">
        <LiveMap
          routes={route ? [route] : []}
          buses={bus.status === 'offline' ? [] : [riderMapBus(bus, network.routes, stopId, now, org.timezone)]}
          selectedStopId={stopId}
          highlightTripId={bus.trip_id}
          followTripId={follow ? bus.trip_id : null}
          label={t('rider.bus.map', { bus: bus.label })}
        />
      </div>
      <section className="space-y-2 rounded-t-2xl border-t border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">{t('rider.bus.header', { bus: bus.label, route: bus.route_name })}</h1>
          <StatusBadge status={badgeStatus(bus)} />
        </div>
        <p className="text-2xl font-semibold" aria-live="polite">{etaLine}</p>
        <p className="text-muted">
          {bus.status === 'delayed' && eta?.kind === 'eta'
            ? t('rider.status.delayed', { ago, eta: formatEta(eta, now, org.timezone) })
            : t('rider.bus.updated', { ago })}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button onClick={() => setShowAlert((v) => !v)} aria-expanded={showAlert} disabled={!stop}>
            <span aria-hidden="true">🔔</span> {t('rider.bus.alertMe')}
          </Button>
          <Button variant={follow ? 'primary' : 'secondary'} aria-pressed={follow} onClick={() => setFollow((v) => !v)}>
            {follow ? t('rider.bus.following') : t('rider.bus.follow')}
          </Button>
          {!savedStopName ? (
            <Link href={`/t/${slug}/stop`} className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-primary">
              {t('rider.stopCard.pick')}
            </Link>
          ) : null}
        </div>
        {showAlert && stop && route ? (
          <AlertSettings slug={slug} routeId={route.id} stopId={stop.id} stopName={stop.name} busLabel={bus.label} />
        ) : null}
      </section>
    </div>
  );
}
