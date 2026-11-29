'use client';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, type ReactNode } from 'react';
import { MapContainer, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import type { LatLngTuple } from '@bus/shared';

// India-wide fallback view until routes load.
const DEFAULT_CENTER: LatLngTuple = [12.97, 77.59];

function FitOnce({ points }: { points: LatLngTuple[] }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || points.length === 0) return;
    done.current = true;
    if (points.length === 1) map.setView(points[0]!, 16);
    else map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 17 });
  }, [map, points]);
  return null;
}

/** OpenStreetMap tiles (free, no key). Heavy traffic → switch to a tile provider (Tech Stack). */
export function BaseMap({
  fitTo,
  children,
  className = 'h-full w-full',
  label,
}: {
  fitTo: LatLngTuple[];
  children: ReactNode;
  className?: string;
  label: string;
}) {
  return (
    <div className={className} role="region" aria-label={label}>
      <MapContainer center={DEFAULT_CENTER} zoom={13} className="h-full w-full" zoomControl attributionControl>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        <FitOnce points={fitTo} />
        {children}
      </MapContainer>
    </div>
  );
}
