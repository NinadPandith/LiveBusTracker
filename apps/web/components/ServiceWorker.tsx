'use client';
import { useEffect } from 'react';

/** Registers public/sw.js (web push + offline page). */
export function ServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // no service worker: alerts won't work, everything else does
    });
  }, []);
  return null;
}
