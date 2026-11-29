'use client';
import { useCallback, useEffect, useState } from 'react';
import { readLocal, writeLocal } from '@/lib/storage';

/** useState backed by localStorage. Starts with `fallback` on the server and first render. */
export function useLocalState<T>(key: string, fallback: T): [T, (value: T) => void, boolean] {
  const [value, setValue] = useState<T>(fallback);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setValue(readLocal(key, fallback));
    setLoaded(true);
    // fallback is a literal at every call site; reading once per key is intended
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback(
    (next: T) => {
      setValue(next);
      writeLocal(key, next);
    },
    [key],
  );
  return [value, set, loaded];
}
