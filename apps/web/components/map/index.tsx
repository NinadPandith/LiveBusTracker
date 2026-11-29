'use client';
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/Skeleton';

// Leaflet touches `window`, so maps only render in the browser.
export const LiveMap = dynamic(() => import('./LiveMap'), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

export const EditorMap = dynamic(() => import('./EditorMap'), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

export type { MapBus } from './LiveMap';
export type { EditorStop } from './EditorMap';
