'use client';
import { useEffect, useMemo } from 'react';
import { CircleMarker, Marker, Polyline, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { BusLive, LatLngTuple, NetworkRoute } from '@bus/shared';
import { BaseMap } from './BaseMap';

export interface MapBus {
  bus: BusLive;
  /** Screen-reader label, e.g. "Bus 3, 6 minutes from your stop, live". */
  ariaLabel: string;
  /** Short text under the label, e.g. "6 min". */
  caption?: string;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function busIcon(item: MapBus, highlighted: boolean): L.DivIcon {
  const { bus } = item;
  const stale = bus.status !== 'live';
  const colour = stale ? '#64748b' : bus.colour;
  const ring = highlighted ? 'box-shadow:0 0 0 3px #fff,0 0 0 6px ' + colour + ';' : 'box-shadow:0 1px 4px rgba(0,0,0,.4);';
  const caption = item.caption
    ? `<span style="display:block;font-size:12px;font-weight:600;opacity:.95">${escapeHtml(item.caption)}</span>`
    : '';
  return L.divIcon({
    className: 'bus-marker',
    iconSize: [0, 0],
    html: `<div role="img" aria-label="${escapeHtml(item.ariaLabel)}" style="transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center">
      <div style="background:${colour};color:#fff;border-radius:10px;padding:3px 8px;font:600 13px/1.25 system-ui,sans-serif;white-space:nowrap;text-align:center;${ring}${stale ? 'opacity:.85;' : ''}">
        <span aria-hidden="true">🚌 </span>${escapeHtml(bus.label)}${caption}
      </div>
      <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:7px solid ${colour}"></div>
    </div>`,
  });
}

function Follow({ bus }: { bus: BusLive | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (bus) map.panTo([bus.lat, bus.lng], { animate: true });
  }, [map, bus]);
  return null;
}

export default function LiveMap({
  routes,
  buses,
  selectedStopId,
  highlightTripId,
  followTripId,
  onStopClick,
  onBusClick,
  label,
  className,
}: {
  routes: NetworkRoute[];
  buses: MapBus[];
  selectedStopId?: string | null;
  highlightTripId?: string | null;
  followTripId?: string | null;
  onStopClick?: (stopId: string) => void;
  onBusClick?: (bus: BusLive) => void;
  label: string;
  className?: string;
}) {
  const fitTo = useMemo<LatLngTuple[]>(() => routes.flatMap((r) => r.path), [routes]);
  const stops = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; lat: number; lng: number; colour: string }>();
    for (const r of routes) for (const s of r.stops) if (!seen.has(s.id)) seen.set(s.id, { ...s, colour: r.colour });
    return Array.from(seen.values());
  }, [routes]);
  const followed = buses.find((b) => b.bus.trip_id === followTripId)?.bus;

  return (
    <BaseMap fitTo={fitTo} label={label} className={className}>
      {routes.map((r) => (
        <Polyline key={r.id} positions={r.path} pathOptions={{ color: r.colour, weight: 5, opacity: 0.75 }} />
      ))}
      {stops.map((s) => {
        const selected = s.id === selectedStopId;
        return (
          <CircleMarker
            key={s.id}
            center={[s.lat, s.lng]}
            radius={selected ? 9 : 6}
            pathOptions={{
              color: selected ? '#111827' : s.colour,
              weight: selected ? 4 : 2,
              fillColor: '#ffffff',
              fillOpacity: 1,
            }}
            eventHandlers={onStopClick ? { click: () => onStopClick(s.id) } : undefined}
          >
            <Tooltip direction="top" offset={[0, -6]}>
              {s.name}
            </Tooltip>
          </CircleMarker>
        );
      })}
      {buses.map((item) => (
        <Marker
          key={item.bus.trip_id}
          position={[item.bus.lat, item.bus.lng]}
          icon={busIcon(item, item.bus.trip_id === highlightTripId)}
          zIndexOffset={item.bus.trip_id === highlightTripId ? 1000 : 0}
          keyboard
          title={item.ariaLabel}
          eventHandlers={onBusClick ? { click: () => onBusClick(item.bus) } : undefined}
        />
      ))}
      {followTripId ? <Follow bus={followed} /> : null}
    </BaseMap>
  );
}
