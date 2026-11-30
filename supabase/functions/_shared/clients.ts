import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { env } from './http.ts';

const options = { auth: { persistSession: false, autoRefreshToken: false } };

/** Service-role client: bypasses RLS. Only ever used inside Edge Functions. */
export function adminClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), options);
}

/** Anon client, for signing a driver in. */
export function anonClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), options);
}

/** Client acting as the caller, so RLS and auth.uid() apply. */
export function userClient(authorization: string): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    ...options,
    global: { headers: { Authorization: authorization } },
  });
}
