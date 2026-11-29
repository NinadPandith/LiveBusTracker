'use client';
import { keys } from '@/lib/storage';
import { useLocalState } from './useLocalState';

/** The rider's stop lives in this browser only (App Flow: no login). */
export function useSavedStop(slug: string) {
  const [stopId, setStopId, loaded] = useLocalState<string | null>(keys.stop(slug), null);
  return { stopId, setStopId, loaded };
}
