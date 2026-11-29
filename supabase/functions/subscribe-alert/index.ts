// subscribe-alert · riders (no login) save or remove a near-stop alert.
// POST   {route_id, stop_id, lead_min, subscription: {endpoint, keys: {p256dh, auth}}} → 200 {ok: true}
// DELETE {endpoint} → 200 {ok: true}
// 400 on an invalid stop/route pair, a private org or a bad subscription.
import { adminClient } from '../_shared/clients.ts';
import { json, preflight, readJson } from '../_shared/http.ts';

interface Body {
  route_id?: string;
  stop_id?: string;
  lead_min?: number;
  endpoint?: string;
  subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validEndpoint(url: string | undefined): url is string {
  if (!url || url.length > 1000) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const body = await readJson<Body>(req);
  if (!body) return json({ error: 'bad_request' }, 400);
  const admin = adminClient();

  if (req.method === 'DELETE') {
    const endpoint = body.endpoint ?? body.subscription?.endpoint;
    if (!validEndpoint(endpoint)) return json({ error: 'bad_request' }, 400);
    await admin.from('push_subscriptions').delete().eq('endpoint', endpoint);
    return json({ ok: true });
  }
  if (req.method !== 'POST') return json({ error: 'bad_request' }, 405);

  const { route_id, stop_id, lead_min = 5, subscription } = body;
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (
    !route_id || !UUID.test(route_id) || !stop_id || !UUID.test(stop_id) ||
    ![3, 5, 10].includes(lead_min) || !validEndpoint(endpoint) || !p256dh || !auth
  ) {
    return json({ error: 'bad_request' }, 400);
  }

  // The stop must be on the route, and the route's org must be public.
  const { data: route } = await admin
    .from('routes')
    .select('id, org_id, active, organisations!inner(is_public), route_stops!inner(stop_id)')
    .eq('id', route_id)
    .eq('route_stops.stop_id', stop_id)
    .maybeSingle();
  const org = route?.organisations as unknown as { is_public: boolean } | undefined;
  if (!route || !route.active || !org?.is_public) {
    return json({ error: 'invalid_route_or_stop' }, 400);
  }

  const { error } = await admin.from('push_subscriptions').upsert(
    {
      org_id: route.org_id,
      route_id,
      stop_id,
      endpoint,
      p256dh,
      auth,
      lead_min,
      active: true,
    },
    { onConflict: 'endpoint' },
  );
  if (error) {
    console.error('subscribe failed', error.message);
    return json({ error: 'server_error' }, 500);
  }
  return json({ ok: true });
});
