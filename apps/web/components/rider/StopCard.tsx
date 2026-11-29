'use client';
import Link from 'next/link';
import { t, type BusLive, type NetworkRoute } from '@bus/shared';
import { etasForStop } from '@/lib/rider';
import { useThrottledText } from '@/hooks/useThrottledText';

/** Bottom card on the live map: the answer first ("Bus 3 in 6 min"). */
export function StopCard({
  slug,
  routes,
  buses,
  stopId,
  now,
  timeZone,
  loaded,
}: {
  slug: string;
  routes: NetworkRoute[];
  buses: BusLive[];
  stopId: string | null;
  now: Date;
  timeZone: string;
  /** False until the first bus positions arrive; nothing is announced before that. */
  loaded: boolean;
}) {
  const stop = stopId ? routes.flatMap((r) => r.stops).find((s) => s.id === stopId) : undefined;
  const etas = stop ? etasForStop(routes, buses, stop.id, now, timeZone) : [];

  let headline: string;
  let lines: { key: string; text: string; href?: string }[] = [];
  if (!stop) {
    headline = t('rider.stopCard.none');
  } else if (etas.length === 1) {
    const e = etas[0]!;
    headline = e.next
      ? e.next.eta.arriving
        ? t('rider.stopCard.savedArriving', { stop: stop.name, bus: e.next.bus.label })
        : t('rider.stopCard.saved', { stop: stop.name, bus: e.next.bus.label, eta: e.next.text })
      : t('rider.stopCard.savedNoBus', { stop: stop.name });
    if (!e.next && e.note) lines = [{ key: e.route.id, text: e.note }];
  } else {
    headline = t('rider.stopCard.savedNoBus', { stop: stop.name });
    lines = etas.map((e) => ({
      key: e.route.id,
      text: e.next
        ? e.next.eta.arriving
          ? t('rider.stopCard.onRouteArriving', { route: e.route.name, bus: e.next.bus.label })
          : t('rider.stopCard.onRoute', { route: e.route.name, bus: e.next.bus.label, eta: e.next.text })
        : (e.note ?? t('rider.stopCard.onRouteNone', { route: e.route.name })),
      href: e.next ? `/t/${slug}/bus/${e.next.bus.bus_id}` : undefined,
    }));
  }
  const firstBus = etas.length === 1 ? etas[0]!.next?.bus : undefined;
  const announced = useThrottledText(loaded ? [headline, ...lines.map((l) => l.text)].join('. ') : '');

  return (
    <section className="rounded-t-2xl border-t border-border bg-surface p-4 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
      <p className="sr-only" aria-live="polite">{announced}</p>
      {firstBus ? (
        <Link href={`/t/${slug}/bus/${firstBus.bus_id}`} className="block text-xl font-semibold leading-snug">
          {headline}
        </Link>
      ) : (
        <p className="text-xl font-semibold leading-snug">{headline}</p>
      )}
      {lines.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {lines.map((l) => (
            <li key={l.key} className="text-base">
              {l.href ? <Link className="underline-offset-2 hover:underline" href={l.href}>{l.text}</Link> : <span className="text-muted">{l.text}</span>}
            </li>
          ))}
        </ul>
      ) : null}
      <Link
        href={`/t/${slug}/stop`}
        className={`mt-3 inline-flex min-h-11 items-center rounded-lg px-4 font-medium ${stop ? 'text-primary' : 'bg-primary text-primary-text'}`}
      >
        {stop ? t('rider.stopCard.change') : t('rider.stopCard.pick')}
      </Link>
    </section>
  );
}
