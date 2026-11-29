'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  ageSeconds,
  formatAgo,
  formatClock,
  t,
  type EtaReport,
  type FleetLive,
  type Network,
} from '@bus/shared';
import { getSupabase } from '@/lib/supabase';
import { useAdmin } from '@/components/admin/AdminContext';
import { useLiveBuses } from '@/hooks/useLiveBuses';
import { LiveMap, type MapBus } from '@/components/map';
import { StatusBadge, badgeStatus, type BadgeStatus } from '@/components/ui/StatusBadge';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Banner } from '@/components/ui/Banner';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

type Filter = 'all' | BadgeStatus;

function statusText(bus: FleetLive, now: Date, timeZone: string): string {
  const ago = formatAgo(ageSeconds(bus.updated_at, now));
  const s = badgeStatus(bus);
  if (s === 'off_route' && bus.off_route_since) return t('admin.dash.offRoute', { time: formatClock(new Date(bus.off_route_since), timeZone) });
  if (s === 'delayed') return t('admin.dash.delayed', { ago });
  if (s === 'offline') return t('admin.dash.offline', { ago });
  return t('admin.dash.liveAgo', { ago });
}

/** Live fleet dashboard (App Flow: admins spend most of their time here). */
export default function FleetDashboard() {
  const { org } = useAdmin();
  const supabase = getSupabase();
  const [network, setNetwork] = useState<Network | null>(null);
  const [report, setReport] = useState<EtaReport | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [ending, setEnding] = useState<FleetLive | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    void supabase.rpc('get_network', { p_org: org.id }).then(({ data }) => setNetwork(data as Network));
    void supabase.rpc('eta_report', { p_org: org.id, p_days: 7 }).then(({ data }) => setReport(data as EtaReport));
  }, [supabase, org.id]);

  const routeIds = useMemo(() => network?.routes.map((r) => r.id) ?? [], [network]);
  const { buses, connection, now, refresh } = useLiveBuses<FleetLive>({
    client: supabase,
    orgId: network ? org.id : null,
    routeIds,
    view: 'fleet_live',
  });

  const counts = useMemo(() => {
    const c = { live: 0, delayed: 0, offline: 0 };
    for (const b of buses) c[b.status]++;
    return c;
  }, [buses]);

  const sorted = useMemo(() => {
    const rank: Record<BadgeStatus, number> = { offline: 0, off_route: 1, delayed: 2, live: 3 };
    return buses
      .filter((b) => filter === 'all' || badgeStatus(b) === filter)
      .sort((a, b) => rank[badgeStatus(a)] - rank[badgeStatus(b)] || a.label.localeCompare(b.label));
  }, [buses, filter]);

  const mapBuses: MapBus[] = buses.map((b) => ({
    bus: b,
    ariaLabel: `${b.label}, ${b.driver_name}, ${statusText(b, now, org.timezone)}`,
    caption: b.status === 'live' ? undefined : t(`status.${b.status}`),
  }));

  async function forceEnd(bus: FleetLive) {
    await supabase.rpc('force_end_trip', { p_trip: bus.trip_id });
    await refresh();
  }

  const filters: { value: Filter; label: string }[] = [
    { value: 'all', label: t('admin.dash.filterAll') },
    { value: 'live', label: t('status.live') },
    { value: 'delayed', label: t('status.delayed') },
    { value: 'offline', label: t('status.offline') },
    { value: 'off_route', label: t('status.offRoute') },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('admin.nav.fleet')}</h1>
        <p className="text-lg" aria-live="polite">
          {buses.length === 0 ? t('admin.dash.none') : t('admin.dash.summary', counts)}
        </p>
      </div>
      {connection === 'offline' ? <Banner tone="warning">{t('rider.msg.reconnecting')}</Banner> : null}

      <div className="h-[45dvh] overflow-hidden rounded-xl border border-border">
        {network ? (
          <LiveMap
            routes={network.routes}
            buses={mapBuses}
            highlightTripId={selected}
            onBusClick={(b) => setSelected(b.trip_id)}
            label={t('admin.nav.fleet')}
          />
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={t('admin.dash.filter')}>
        {filters.map((f) => (
          <Button key={f.value} variant={filter === f.value ? 'primary' : 'secondary'} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </Button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-[640px] text-left">
          <thead className="border-b border-border text-sm text-muted">
            <tr>
              <th className="p-3">{t('admin.dash.colBus')}</th>
              <th className="p-3">{t('admin.dash.colStatus')}</th>
              <th className="p-3">{t('admin.dash.colDriver')}</th>
              <th className="p-3">{t('admin.dash.colRoute')}</th>
              <th className="p-3"><span className="sr-only">{t('admin.dash.actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-4 text-center text-muted">{t('admin.dash.none')}</td>
              </tr>
            ) : null}
            {sorted.map((b) => {
              const s = badgeStatus(b);
              const alarm = b.status === 'offline' || (b.status === 'delayed' && ageSeconds(b.updated_at, now) > 300);
              return (
                <tr
                  key={b.trip_id}
                  className={`border-b border-border last:border-0 ${alarm ? 'bg-danger-bg' : ''} ${selected === b.trip_id ? 'outline outline-2 outline-primary' : ''}`}
                  onClick={() => setSelected(b.trip_id)}
                >
                  <td className="p-3 font-medium">{b.label}</td>
                  <td className="p-3">
                    <StatusBadge status={s} />
                    <span className="ml-2 text-sm text-muted">{statusText(b, now, org.timezone)}</span>
                  </td>
                  <td className="p-3">{b.driver_name}</td>
                  <td className="p-3">
                    <span aria-hidden="true" className="mr-2 inline-block h-3 w-3 rounded-full" style={{ background: b.colour }} />
                    {b.route_name}
                  </td>
                  <td className="space-x-2 whitespace-nowrap p-3 text-right">
                    <a className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-primary hover:bg-surface-2" href={`tel:${b.driver_phone}`}>
                      {t('admin.dash.call')}
                    </a>
                    <Button variant="secondary" onClick={() => setEnding(b)}>{t('admin.dash.forceEnd')}</Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Card>
        <h2 className="font-semibold">{t('admin.dash.etaReport')}</h2>
        <p className="text-muted">
          {report && report.n > 0 && report.median_error_s !== null
            ? t('admin.dash.etaMedian', { min: (report.median_error_s / 60).toFixed(1), n: report.n })
            : t('admin.dash.etaNone')}
        </p>
      </Card>

      <ConfirmDialog
        open={ending !== null}
        message={t('admin.dash.forceEndConfirm', { bus: ending?.label ?? '' })}
        confirmLabel={t('admin.dash.forceEnd')}
        onCancel={() => setEnding(null)}
        onConfirm={() => {
          if (ending) void forceEnd(ending);
          setEnding(null);
        }}
      />
    </div>
  );
}
