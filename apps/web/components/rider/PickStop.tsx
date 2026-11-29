'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatDistance, haversineM, t, type NetworkStop } from '@bus/shared';
import { useOrgNetwork } from '@/hooks/useOrgNetwork';
import { useSavedStop } from '@/hooks/useSavedStop';
import { Button } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Banner';
import { RiderStates } from './RiderStates';

type Geo = { state: 'idle' } | { state: 'asking' } | { state: 'denied' } | { state: 'ok'; lat: number; lng: number };

/** Pick my stop: search, sorted by distance when location is allowed, else A–Z. */
export function PickStop({ slug }: { slug: string }) {
  const router = useRouter();
  const net = useOrgNetwork(slug);
  const { stopId, setStopId } = useSavedStop(slug);
  const [query, setQuery] = useState('');
  const [geo, setGeo] = useState<Geo>({ state: 'idle' });
  const [saved, setSaved] = useState(false);

  // Only stops on active routes are worth picking.
  const stops = useMemo<NetworkStop[]>(() => {
    if (net.state !== 'ready') return [];
    const seen = new Map<string, NetworkStop>();
    for (const r of net.network.routes) for (const s of r.stops) seen.set(s.id, s);
    return Array.from(seen.values());
  }, [net]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q ? stops.filter((s) => s.name.toLowerCase().includes(q)) : stops;
    const withDistance = filtered.map((s) => ({
      stop: s,
      distance: geo.state === 'ok' ? haversineM(geo, s) : null,
    }));
    return withDistance.sort((a, b) =>
      a.distance !== null && b.distance !== null ? a.distance - b.distance : a.stop.name.localeCompare(b.stop.name),
    );
  }, [stops, query, geo]);

  if (net.state !== 'ready') return <RiderStates net={net} />;

  function locate() {
    if (!('geolocation' in navigator)) return setGeo({ state: 'denied' });
    setGeo({ state: 'asking' });
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ state: 'ok', lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setGeo({ state: 'denied' }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }

  function choose(id: string) {
    setStopId(id);
    setSaved(true);
    window.setTimeout(() => router.push(`/t/${slug}`), 900);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <Link href={`/t/${slug}`} className="inline-flex min-h-11 items-center rounded-lg px-2 text-primary" aria-label={t('common.back')}>
          ←
        </Link>
        <h1 className="text-xl font-semibold">{t('rider.pick.title')}</h1>
      </div>
      <input
        type="search"
        className="min-h-12 w-full rounded-lg border border-border bg-surface px-3 text-lg"
        placeholder={t('rider.pick.search')}
        aria-label={t('rider.pick.search')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoFocus
      />
      {geo.state === 'idle' || geo.state === 'asking' ? (
        <Button variant="secondary" onClick={locate} disabled={geo.state === 'asking'}>
          {t('rider.pick.useLocation')}
        </Button>
      ) : null}
      {geo.state === 'denied' ? <Banner>{t('rider.msg.locationDenied')}</Banner> : null}
      {saved ? <Banner tone="success">{t('rider.pick.saved')}</Banner> : null}
      {list.length === 0 ? <p className="text-muted">{t('rider.pick.noMatch', { q: query })}</p> : null}
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {list.map(({ stop, distance }) => (
          <li key={stop.id}>
            <button
              type="button"
              onClick={() => choose(stop.id)}
              aria-current={stop.id === stopId ? 'true' : undefined}
              className={`flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left text-lg hover:bg-surface-2 ${stop.id === stopId ? 'font-semibold' : ''}`}
            >
              <span>{stop.name}</span>
              {distance !== null ? <span className="text-sm text-muted">{t('rider.pick.away', { distance: formatDistance(distance) })}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
