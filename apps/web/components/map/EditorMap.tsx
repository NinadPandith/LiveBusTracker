'use client';
import { useMemo } from 'react';
import { CircleMarker, Marker, Polyline, Tooltip, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import type { LatLngTuple, NetworkStop } from '@bus/shared';
import { BaseMap } from './BaseMap';

export interface EditorStop {
  key: string;
  name: string;
  lat: number;
  lng: number;
  far: boolean;
}

function stopIcon(n: number, far: boolean): L.DivIcon {
  const bg = far ? '#b91c1c' : '#111827';
  return L.divIcon({
    className: 'bus-marker',
    iconSize: [0, 0],
    html: `<div style="transform:translate(-50%,-50%);width:26px;height:26px;border-radius:50%;background:${bg};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font:700 13px system-ui;box-shadow:0 1px 4px rgba(0,0,0,.4)">${n}</div>`,
  });
}

function ClickCapture({ onClick }: { onClick: (p: LatLngTuple) => void }) {
  useMapEvents({ click: (e) => onClick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

export default function EditorMap({
  path,
  colour,
  stops,
  otherStops,
  onMapClick,
  onStopMove,
  onExistingStopClick,
  label,
}: {
  path: LatLngTuple[];
  colour: string;
  stops: EditorStop[];
  otherStops: NetworkStop[];
  onMapClick: (p: LatLngTuple) => void;
  onStopMove: (key: string, p: LatLngTuple) => void;
  onExistingStopClick: (stop: NetworkStop) => void;
  label: string;
}) {
  // Fit to whatever exists when the editor opens.
  const fitTo = useMemo<LatLngTuple[]>(
    () => [...path, ...stops.map((s) => [s.lat, s.lng] as LatLngTuple), ...otherStops.map((s) => [s.lat, s.lng] as LatLngTuple)],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the first value is used
    [],
  );
  return (
    <BaseMap fitTo={fitTo} label={label}>
      <ClickCapture onClick={onMapClick} />
      {path.length > 1 ? <Polyline positions={path} pathOptions={{ color: colour, weight: 5 }} /> : null}
      {path.map((p, i) => (
        <CircleMarker key={i} center={p} radius={4} pathOptions={{ color: colour, fillColor: '#fff', fillOpacity: 1, weight: 2 }} />
      ))}
      {otherStops.map((s) => (
        <CircleMarker
          key={s.id}
          center={[s.lat, s.lng]}
          radius={6}
          pathOptions={{ color: '#64748b', fillColor: '#fff', fillOpacity: 0.9, weight: 2, dashArray: '3' }}
          eventHandlers={{ click: (e) => { L.DomEvent.stopPropagation(e); onExistingStopClick(s); } }}
        >
          <Tooltip direction="top">{s.name}</Tooltip>
        </CircleMarker>
      ))}
      {stops.map((s, i) => (
        <Marker
          key={s.key}
          position={[s.lat, s.lng]}
          icon={stopIcon(i + 1, s.far)}
          draggable
          title={s.name}
          eventHandlers={{
            dragend: (e) => {
              const ll = (e.target as L.Marker).getLatLng();
              onStopMove(s.key, [ll.lat, ll.lng]);
            },
          }}
        >
          <Tooltip direction="top" offset={[0, -12]}>
            {s.name}
          </Tooltip>
        </Marker>
      ))}
    </BaseMap>
  );
}
