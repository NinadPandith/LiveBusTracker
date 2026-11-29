'use client';
import { useEffect, useState } from 'react';

/** Re-render every `intervalMs` so ages ("10 s ago") and statuses stay current. */
export function useNow(intervalMs = 5000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
