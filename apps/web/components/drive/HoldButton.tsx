'use client';
import { useRef, useState } from 'react';
import { t } from '@bus/shared';

/** "Hold to STOP" for 2 s, so a bump in the holder can't end the trip (App Flow). */
export function HoldButton({ onHeld, holdMs = 2000 }: { onHeld: () => void; holdMs?: number }) {
  const [progress, setProgress] = useState(0);
  const timer = useRef<number | null>(null);
  const started = useRef(0);

  const stop = () => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    setProgress(0);
  };
  const start = () => {
    started.current = Date.now();
    timer.current = window.setInterval(() => {
      const p = Math.min(1, (Date.now() - started.current) / holdMs);
      setProgress(p);
      if (p >= 1) {
        stop();
        onHeld();
      }
    }, 50);
  };

  return (
    <button
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && timer.current === null) start();
      }}
      onKeyUp={stop}
      onContextMenu={(e) => e.preventDefault()}
      className="relative min-h-20 w-full touch-none select-none overflow-hidden rounded-2xl bg-danger text-2xl font-bold text-white"
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-black/30" style={{ width: `${progress * 100}%` }} />
      <span className="relative">{progress > 0 ? t('driver.pwa.holding') : t('driver.trip.stop')}</span>
    </button>
  );
}
