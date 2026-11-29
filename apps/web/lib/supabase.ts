import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * The only place the web app creates Supabase clients (CLAUDE.md rule).
 * Uses the public anon key only; the service role key never comes here.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const supabaseConfigured = Boolean(url && anonKey);

let webClient: SupabaseClient | null = null;
let driverClient: SupabaseClient | null = null;

function make(storageKey: string): SupabaseClient {
  // Without config we still return a client (pointing nowhere) so pages can
  // render their "not configured" message instead of crashing the build.
  return createClient(url || 'http://127.0.0.1:54321', anonKey || 'not-configured', {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey },
    realtime: { params: { eventsPerSecond: 10 } },
  });
}

/** Riders (anonymous) and admins (signed in). */
export function getSupabase(): SupabaseClient {
  webClient ??= make('bus-web-auth');
  return webClient;
}

/**
 * Drivers using the browser fallback (/drive). A separate session store so a
 * driver and an admin can share one browser without signing each other out.
 */
export function getDriverSupabase(): SupabaseClient {
  driverClient ??= make('bus-driver-auth');
  return driverClient;
}

export function functionUrl(name: string): string {
  return `${url}/functions/v1/${name}`;
}

export async function callFunction<T>(
  name: string,
  init: { method?: 'POST' | 'DELETE'; body: unknown; accessToken?: string },
): Promise<{ status: number; data: T | null }> {
  const res = await fetch(functionUrl(name), {
    method: init.method ?? 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey,
      Authorization: `Bearer ${init.accessToken ?? anonKey}`,
    },
    body: JSON.stringify(init.body),
  });
  let data: T | null = null;
  try {
    data = (await res.json()) as T;
  } catch {
    data = null;
  }
  return { status: res.status, data };
}
