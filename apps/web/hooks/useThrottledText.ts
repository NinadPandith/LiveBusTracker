'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Screen readers hear ETA changes at most once a minute (Content Guidelines:
 * aria-live="polite", not flooded).
 */
export function useThrottledText(text: string, intervalMs = 60_000): string {
  const [announced, setAnnounced] = useState(text);
  const last = useRef(0);
  useEffect(() => {
    if (text === '') return;
    const wait = last.current + intervalMs - Date.now();
    if (wait <= 0) {
      last.current = Date.now();
      setAnnounced(text);
      return;
    }
    const id = window.setTimeout(() => {
      last.current = Date.now();
      setAnnounced(text);
    }, wait);
    return () => window.clearTimeout(id);
  }, [text, intervalMs]);
  return announced;
}
