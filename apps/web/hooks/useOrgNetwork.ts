'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Network, Organisation } from '@bus/shared';
import { getSupabase } from '@/lib/supabase';

export type NetworkState =
  | { state: 'loading' }
  | { state: 'not_found' }
  | { state: 'error'; retry: () => void }
  | { state: 'ready'; org: Organisation; network: Network };

/** Org by link slug, then its routes and stops (get_network). */
export function useOrgNetwork(slug: string): NetworkState {
  const [result, setResult] = useState<NetworkState>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = getSupabase();
      const { data: org, error } = await supabase
        .from('organisations')
        .select('id, name, slug, type, timezone, is_public')
        .eq('slug', slug)
        .maybeSingle();
      if (cancelled) return;
      if (error) return setResult({ state: 'error', retry });
      if (!org) return setResult({ state: 'not_found' });
      const { data: network, error: netError } = await supabase.rpc('get_network', { p_org: org.id });
      if (cancelled) return;
      if (netError || !network) return setResult({ state: 'error', retry });
      setResult({ state: 'ready', org: org as Organisation, network: network as Network });
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, attempt, retry]);

  return result;
}
