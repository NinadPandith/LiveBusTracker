'use client';
import { useMemo } from 'react';
import { getSupabase } from '@/lib/supabase';
import { useOrgNetwork } from './useOrgNetwork';
import { useLiveBuses } from './useLiveBuses';

/** Everything a rider page needs: org, routes, stops and live buses. */
export function useRiderData(slug: string) {
  const net = useOrgNetwork(slug);
  const ready = net.state === 'ready' ? net : null;
  const routeIds = useMemo(() => ready?.network.routes.map((r) => r.id) ?? [], [ready]);
  const live = useLiveBuses({ client: getSupabase(), orgId: ready?.org.id ?? null, routeIds });
  return { net, ...live };
}
