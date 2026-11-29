// driver-login · POST {phone, pin} → a normal Supabase session for the
// driver's hidden auth user. See docs/specs/05-backend-schema.md.
//
// 200 {access_token, refresh_token, driver: {id, name, org_id}}
// 401 {error: "wrong_pin", tries_left}   423 {error: "locked", until}
// 404 {error: "not_registered"}          400 {error: "bad_request"}
import { adminClient, anonClient } from '../_shared/clients.ts';
import { json, preflight, readJson } from '../_shared/http.ts';

interface Body {
  phone?: string;
  pin?: string;
}

type Check =
  | { status: 'ok'; email: string; password: string; driver: { id: string; name: string; org_id: string } }
  | { status: 'wrong_pin'; tries_left: number }
  | { status: 'locked'; until: string }
  | { status: 'not_registered' };

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'bad_request' }, 405);

  const body = await readJson<Body>(req);
  const phone = body?.phone?.trim() ?? '';
  const pin = body?.pin?.trim() ?? '';
  if (!/^\+91[0-9]{10}$/.test(phone) || !/^[0-9]{4}$/.test(pin)) {
    return json({ error: 'bad_request' }, 400);
  }

  const { data, error } = await adminClient().rpc('driver_login_check', { p_phone: phone, p_pin: pin });
  if (error || !data) {
    console.error('driver_login_check failed', error?.message);
    return json({ error: 'server_error' }, 500);
  }
  const check = data as Check;

  switch (check.status) {
    case 'not_registered':
      return json({ error: 'not_registered' }, 404);
    case 'locked':
      return json({ error: 'locked', until: check.until }, 423);
    case 'wrong_pin':
      return json({ error: 'wrong_pin', tries_left: check.tries_left }, 401);
    case 'ok': {
      const { data: session, error: signInError } = await anonClient().auth.signInWithPassword({
        email: check.email,
        password: check.password,
      });
      if (signInError || !session.session) {
        console.error('driver sign-in failed', signInError?.message);
        return json({ error: 'server_error' }, 500);
      }
      return json({
        access_token: session.session.access_token,
        refresh_token: session.session.refresh_token,
        driver: check.driver,
      });
    }
  }
});
