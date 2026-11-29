'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  DEFAULT_TYPICAL_SPEED_KMH,
  ROUTE_NAME_MAX,
  STOP_FAR_FROM_ROUTE_M,
  formatDistance,
  lineLengthM,
  projectOntoLine,
  t,
  type LatLngTuple,
  type NetworkStop,
} from '@bus/shared';
import { getSupabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { EditorMap, type EditorStop } from '@/components/map';
import { Button } from '@/components/ui/Button';
import { Field, SelectField } from '@/components/ui/Field';
import { Banner } from '@/components/ui/Banner';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAdmin } from './AdminContext';
import { useAdminNetwork } from './useAdminNetwork';

interface DraftStop {
  key: string;
  id?: string;
  name: string;
  lat: number;
  lng: number;
}

type Mode = 'path' | 'stops';
const PALETTE = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#4d7c0f'];
const newKey = () => Math.random().toString(36).slice(2);

export function RouteEditor({ routeId }: { routeId: string | null }) {
  const router = useRouter();
  const { org } = useAdmin();
  const { network } = useAdminNetwork(org.id);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState('');
  const [colour, setColour] = useState(PALETTE[0]!);
  const [speed, setSpeed] = useState(DEFAULT_TYPICAL_SPEED_KMH);
  const [active, setActive] = useState(true);
  const [path, setPath] = useState<LatLngTuple[]>([]);
  const [stops, setStops] = useState<DraftStop[]>([]);
  const [mode, setMode] = useState<Mode>('path');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [busLive, setBusLive] = useState(false);

  // Load the route once the network arrives.
  useEffect(() => {
    if (!network || ready) return;
    if (routeId) {
      const r = network.routes.find((x) => x.id === routeId);
      if (r) {
        setName(r.name);
        setColour(r.colour);
        setSpeed(Number(r.typical_speed_kmh));
        setActive(r.active);
        setPath(r.path);
        setStops(r.stops.map((s) => ({ key: s.id, id: s.id, name: s.name, lat: s.lat, lng: s.lng })));
        setMode('stops');
      }
    } else {
      setColour(PALETTE[network.routes.length % PALETTE.length]!);
    }
    setReady(true);
  }, [network, routeId, ready]);

  useEffect(() => {
    if (!routeId) return;
    void getSupabase()
      .from('bus_live')
      .select('trip_id', { count: 'exact', head: true })
      .eq('route_id', routeId)
      .then(({ count }) => setBusLive((count ?? 0) > 0));
  }, [routeId]);

  const line = useMemo(() => path.map(([lat, lng]) => ({ lat, lng })), [path]);
  const editorStops: EditorStop[] = useMemo(
    () =>
      stops.map((s) => {
        const proj = line.length > 1 ? projectOntoLine(s, line) : null;
        return { key: s.key, name: s.name, lat: s.lat, lng: s.lng, far: proj ? proj.offsetM > STOP_FAR_FROM_ROUTE_M : false };
      }),
    [stops, line],
  );
  const otherStops: NetworkStop[] = useMemo(
    () => (network?.stops ?? []).filter((s) => !stops.some((d) => d.id === s.id)),
    [network, stops],
  );

  function onMapClick([lat, lng]: LatLngTuple) {
    if (mode === 'path') setPath((p) => [...p, [lat, lng]]);
    else setStops((s) => [...s, { key: newKey(), name: t('admin.routes.newStop', { n: s.length + 1 }), lat, lng }]);
  }

  function move(index: number, delta: -1 | 1) {
    setStops((s) => {
      const next = s.slice();
      const target = index + delta;
      if (target < 0 || target >= next.length) return s;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  }

  async function save() {
    setError(null);
    if (path.length < 2) return setError(t('admin.msg.routeNoPath'));
    if (stops.length < 2) return setError(t('admin.msg.routeTooFewStops'));
    setSaving(true);
    const { error: rpcError } = await getSupabase().rpc('save_route', {
      p_route: {
        id: routeId,
        org_id: org.id,
        name: name.trim(),
        colour,
        typical_speed_kmh: speed,
        active,
        path,
        stops: stops.map((s) => ({ id: s.id, name: s.name.trim(), lat: s.lat, lng: s.lng })),
      },
    });
    setSaving(false);
    if (rpcError) return setError(friendlyError(rpcError));
    router.push('/admin/routes');
  }

  if (!ready) return <Skeleton className="h-[70dvh]" />;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('admin.routes.mapMode')}>
          <Button variant={mode === 'path' ? 'primary' : 'secondary'} aria-pressed={mode === 'path'} onClick={() => setMode('path')}>
            {t('admin.routes.modePath')}
          </Button>
          <Button variant={mode === 'stops' ? 'primary' : 'secondary'} aria-pressed={mode === 'stops'} onClick={() => setMode('stops')}>
            {t('admin.routes.modeStops')}
          </Button>
          {mode === 'path' ? (
            <>
              <Button variant="ghost" disabled={path.length === 0} onClick={() => setPath((p) => p.slice(0, -1))}>
                {t('admin.routes.undo')}
              </Button>
              <Button variant="ghost" disabled={path.length === 0} onClick={() => setPath([])}>
                {t('admin.routes.clear')}
              </Button>
            </>
          ) : null}
          <span className="text-sm text-muted">{line.length > 1 ? formatDistance(lineLengthM(line)) : ''}</span>
        </div>
        <p className="text-sm text-muted">{mode === 'path' ? t('admin.routes.hint') : t('admin.routes.hintStops')}</p>
        <div className="h-[60dvh] overflow-hidden rounded-xl border border-border lg:h-[72dvh]">
          <EditorMap
            path={path}
            colour={colour}
            stops={editorStops}
            otherStops={otherStops}
            onMapClick={onMapClick}
            onStopMove={(key, [lat, lng]) => setStops((s) => s.map((x) => (x.key === key ? { ...x, lat, lng } : x)))}
            onExistingStopClick={(s) => setStops((d) => [...d, { key: s.id, id: s.id, name: s.name, lat: s.lat, lng: s.lng }])}
            label={t('admin.routes.title')}
          />
        </div>
      </div>

      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {busLive ? <Banner tone="warning">{t('admin.routes.liveWarning')}</Banner> : null}
        <Field label={t('admin.routes.name')} required maxLength={ROUTE_NAME_MAX} placeholder="Main Gate → Hostel" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t('admin.routes.colour')}</span>
            <input type="color" className="h-11 w-full rounded-lg border border-border bg-surface" value={colour} onChange={(e) => setColour(e.target.value)} />
          </label>
          <Field label={t('admin.routes.speed')} type="number" min={5} max={80} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
        </div>

        <h2 className="pt-2 font-semibold">{t('admin.routes.stops')}</h2>
        {stops.length === 0 ? <p className="text-sm text-muted">{t('admin.routes.hintStops')}</p> : null}
        <ol className="space-y-2">
          {stops.map((s, i) => {
            const far = editorStops[i]?.far;
            const offset = far && line.length > 1 ? Math.round(projectOntoLine(s, line)!.offsetM) : 0;
            return (
              <li key={s.key} className="rounded-lg border border-border bg-surface p-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 text-center font-semibold" aria-hidden="true">{i + 1}</span>
                  <input
                    aria-label={`${t('admin.routes.stopName')} ${i + 1}`}
                    className="min-h-10 flex-1 rounded border border-border bg-surface px-2"
                    maxLength={40}
                    value={s.name}
                    onChange={(e) => setStops((d) => d.map((x) => (x.key === s.key ? { ...x, name: e.target.value } : x)))}
                  />
                  <button type="button" className="min-h-10 min-w-10 rounded hover:bg-surface-2" aria-label={t('admin.routes.moveUp', { stop: s.name })} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="min-h-10 min-w-10 rounded hover:bg-surface-2" aria-label={t('admin.routes.moveDown', { stop: s.name })} disabled={i === stops.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="min-h-10 min-w-10 rounded text-danger hover:bg-surface-2" aria-label={t('admin.routes.remove', { stop: s.name })} onClick={() => setStops((d) => d.filter((x) => x.key !== s.key))}>✕</button>
                </div>
                {far ? <p className="mt-1 text-sm text-danger">{t('admin.msg.stopFar', { n: offset })}</p> : null}
              </li>
            );
          })}
        </ol>
        {otherStops.length > 0 ? (
          <SelectField
            label={t('admin.routes.addExisting')}
            value=""
            onChange={(e) => {
              const s = otherStops.find((x) => x.id === e.target.value);
              if (s) setStops((d) => [...d, { key: s.id, id: s.id, name: s.name, lat: s.lat, lng: s.lng }]);
            }}
          >
            <option value="">—</option>
            {otherStops.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </SelectField>
        ) : null}

        <label className="flex items-center gap-2 pt-2">
          <input type="checkbox" className="h-5 w-5" checked={active} onChange={(e) => setActive(e.target.checked)} />
          <span>{t('admin.routes.visible')}</span>
        </label>

        {error ? <Banner tone="error">{error}</Banner> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={saving} className="flex-1">
            {saving ? t('common.saving') : t('common.save')}
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.push('/admin/routes')}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </div>
  );
}
