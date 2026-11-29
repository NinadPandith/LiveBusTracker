import { callFunction } from './supabase';

/** Web push subscribe / unsubscribe for near-stop alerts (PRD R7). */
const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    Boolean(vapidKey)
  );
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export type SubscribeResult = 'ok' | 'denied' | 'failed';

export async function subscribeAlert(routeId: string, stopId: string, leadMin: number): Promise<{ result: SubscribeResult; endpoint?: string }> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { result: 'denied' };
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) }));
    const res = await callFunction('subscribe-alert', {
      body: { route_id: routeId, stop_id: stopId, lead_min: leadMin, subscription: sub.toJSON() },
    });
    return res.status === 200 ? { result: 'ok', endpoint: sub.endpoint } : { result: 'failed' };
  } catch {
    return { result: 'failed' };
  }
}

export async function unsubscribeAlert(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await callFunction('subscribe-alert', { method: 'DELETE', body: { endpoint: sub.endpoint } });
    await sub.unsubscribe();
  } catch {
    // already gone
  }
}
