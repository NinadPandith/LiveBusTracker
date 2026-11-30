// send-alerts · called every minute by pg_cron with the service role key.
// Sends the web pushes alerts_due() lists, at most one of each kind per
// subscription per trip, and drops subscriptions the browser has revoked.
// → 200 {sent, removed}
import webpush from 'npm:web-push@3.6.7';
import { adminClient } from '../_shared/clients.ts';
import { env, json, safeEqual } from '../_shared/http.ts';
import { notificationText } from '../_shared/messages.ts';

interface Due {
  subscription_id: string;
  trip_id: string;
  kind: 'arrival' | 'delay';
  endpoint: string;
  p256dh: string;
  auth: string;
  org_slug: string;
  route_id: string;
  stop_id: string;
  bus_id: string;
  bus_label: string;
  stop_name: string;
  minutes: number;
}

Deno.serve(async (req) => {
  const expected = `Bearer ${env('SUPABASE_SERVICE_ROLE_KEY')}`;
  if (!safeEqual(req.headers.get('Authorization') ?? '', expected)) {
    return json({ error: 'unauthorized' }, 401);
  }

  webpush.setVapidDetails(
    Deno.env.get('VAPID_SUBJECT') ?? 'mailto:transport-office@example.com',
    env('VAPID_PUBLIC_KEY'),
    env('VAPID_PRIVATE_KEY'),
  );

  const admin = adminClient();
  const { data, error } = await admin.rpc('alerts_due');
  if (error) {
    console.error('alerts_due failed', error.message);
    return json({ error: 'server_error' }, 500);
  }

  let sent = 0;
  let removed = 0;
  for (const due of (data ?? []) as Due[]) {
    // Claim the delivery first so an overlapping run can't send it twice.
    const { data: claimed } = await admin
      .from('alert_deliveries')
      .upsert(
        { subscription_id: due.subscription_id, trip_id: due.trip_id, kind: due.kind },
        { onConflict: 'subscription_id,trip_id,kind', ignoreDuplicates: true },
      )
      .select('subscription_id');
    if (!claimed || claimed.length === 0) continue;

    const vars = { bus: due.bus_label, stop: due.stop_name, min: due.minutes };
    const payload = JSON.stringify({
      title: notificationText(due.kind === 'arrival' ? 'notif.near.title' : 'notif.delay.title', vars, 30),
      body: notificationText(due.kind === 'arrival' ? 'notif.near.body' : 'notif.delay.body', vars, 70),
      url: `/t/${due.org_slug}/bus/${due.bus_id}`,
      tag: `bus-${due.trip_id}-${due.kind}`,
    });

    try {
      await webpush.sendNotification(
        { endpoint: due.endpoint, keys: { p256dh: due.p256dh, auth: due.auth } },
        payload,
        { TTL: 300, urgency: 'high' },
      );
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await admin.from('push_subscriptions').delete().eq('id', due.subscription_id);
        removed++;
      } else {
        console.error('push failed', status, (err as Error).message);
      }
    }
  }

  return json({ sent, removed });
});
