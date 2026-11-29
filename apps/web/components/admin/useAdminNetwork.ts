'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Network } from '@bus/shared';
import { getSupabase } from '@/lib/supabase';

/** All routes (including hidden ones) and stops of the admin's org. */
export function useAdminNetwork(orgId: string) {
  const [network, setNetwork] = useState<Network | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    const { data, error: rpcError } = await getSupabase().rpc('get_network', { p_org: orgId, p_include_inactive: true });
    if (rpcError) setError(true);
    else {
      setError(false);
      setNetwork(data as Network);
    }
  }, [orgId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { network, error, reload };
}
