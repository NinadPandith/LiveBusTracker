'use client';
import { useEffect, useState } from 'react';

/** False while the tab is hidden, so we can drop real-time connections (Tech Stack: free tier). */
export function useVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return visible;
}
