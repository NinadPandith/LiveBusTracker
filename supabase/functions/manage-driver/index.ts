// manage-driver · admin-only driver management. PINs are generated here,
// stored only as a bcrypt hash and shown to the admin once.
//
// POST {action: "create", org_id, name, phone}      → 200 {driver_id, pin}
// POST {action: "reset_pin", driver_id}             → 200 {driver_id, pin}
// POST {action: "update", driver_id, name?, phone?} → 200 {driver_id}
// POST {action: "deactivate" | "activate", driver_id} → 200 {driver_id}
// 401 not signed in · 403 not an admin of the driver's org · 409 duplicate_phone
import { adminClient, userClient } from '../_shared/clients.ts';
import { json, preflight, readJson } from '../_shared/http.ts';

interface Body {
  action?: 'create' | 'reset_pin' | 'update' | 'deactivate' | 'activate';
  org_id?: string;
  driver_id?: string;
  name?: string;
  phone?: string;
}

const PHONE = /^\+91[0-9]{10}$/;

function randomPin(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]! % 10000;
  return n.toString().padStart(4, '0');
}

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, '');
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'bad_request' }, 405);

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'unauthorized' }, 401);
  const caller = userClient(authorization);
  const { data: who } = await caller.auth.getUser();
  if (!who.user) return json({ error: 'unauthorized' }, 401);

  const body = await readJson<Body>(req);
  if (!body?.action) return json({ error: 'bad_request' }, 400);

  const admin = adminClient();

  // Work out which org this request touches, then check the caller runs it.
  let orgId = body.org_id;
  if (body.action !== 'create') {
    if (!body.driver_id) return json({ error: 'bad_request' }, 400);
    const { data: driver } = await admin.from('drivers').select('org_id').eq('id', body.driver_id).maybeSingle();
    if (!driver) return json({ error: 'not_found' }, 404);
    orgId = driver.org_id as string;
  }
  if (!orgId) return json({ error: 'bad_request' }, 400);
  const { data: isAdmin } = await caller.rpc('is_org_admin', { p_org: orgId });
  if (isAdmin !== true) return json({ error: 'forbidden' }, 403);

  const name = body.name?.trim();
  const phone = body.phone?.trim();
  if (phone !== undefined && !PHONE.test(phone)) return json({ error: 'bad_phone' }, 400);
  if (name !== undefined && (name.length < 1 || name.length > 60)) return json({ error: 'bad_name' }, 400);

  if (phone) {
    const { data: clash } = await admin
      .from('drivers')
      .select('id')
      .eq('phone', phone)
      .neq('id', body.driver_id ?? '00000000-0000-0000-0000-000000000000')
      .maybeSingle();
    if (clash) return json({ error: 'duplicate_phone' }, 409);
  }

  switch (body.action) {
    case 'create': {
      if (!name || !phone) return json({ error: 'bad_request' }, 400);
      const driverId = crypto.randomUUID();
      const pin = randomPin();
      const password = randomPassword();

      const { data: hash, error: hashError } = await admin.rpc('hash_pin', { p_pin: pin });
      if (hashError) return json({ error: 'server_error' }, 500);

      // The driver's hidden auth account. Drivers never see this email.
      const { data: created, error: userError } = await admin.auth.admin.createUser({
        email: `d-${driverId}@drivers.invalid`,
        password,
        email_confirm: true,
        app_metadata: { role: 'driver', driver_id: driverId },
      });
      if (userError || !created.user) {
        console.error('createUser failed', userError?.message);
        return json({ error: 'server_error' }, 500);
      }

      const { error: insertError } = await admin.from('drivers').insert({
        id: driverId,
        org_id: orgId,
        name,
        phone,
        pin_hash: hash as string,
        auth_user_id: created.user.id,
      });
      if (!insertError) {
        const { error: credError } = await admin
          .from('driver_credentials')
          .insert({ driver_id: driverId, auth_password: password });
        if (!credError) return json({ driver_id: driverId, pin });
      }
      // Roll back so a retry starts clean.
      await admin.from('drivers').delete().eq('id', driverId);
      await admin.auth.admin.deleteUser(created.user.id);
      const duplicate = insertError?.code === '23505';
      return json({ error: duplicate ? 'duplicate_phone' : 'server_error' }, duplicate ? 409 : 500);
    }

    case 'reset_pin': {
      const pin = randomPin();
      const { error } = await admin.rpc('driver_set_pin', { p_driver: body.driver_id, p_pin: pin });
      if (error) return json({ error: 'server_error' }, 500);
      return json({ driver_id: body.driver_id, pin });
    }

    case 'update': {
      const patch: Record<string, string> = {};
      if (name) patch.name = name;
      if (phone) patch.phone = phone;
      const { error } = await admin.from('drivers').update(patch).eq('id', body.driver_id!);
      if (error) return json({ error: error.code === '23505' ? 'duplicate_phone' : 'server_error' }, 500);
      return json({ driver_id: body.driver_id });
    }

    case 'deactivate':
    case 'activate': {
      // Deactivating ends the driver's live trip (trigger) and current_driver()
      // stops matching, so RLS shuts them out at once.
      const { error } = await admin
        .from('drivers')
        .update({ active: body.action === 'activate' })
        .eq('id', body.driver_id!);
      if (error) return json({ error: 'server_error' }, 500);
      return json({ driver_id: body.driver_id });
    }
  }
});
