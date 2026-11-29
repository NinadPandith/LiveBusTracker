import type { ReactNode } from 'react';

type Tone = 'info' | 'warning' | 'error' | 'success';

const tones: Record<Tone, string> = {
  info: 'bg-surface-2 text-text border-border',
  warning: 'bg-delayed-bg text-text border-delayed',
  error: 'bg-danger-bg text-text border-danger',
  success: 'bg-live-bg text-text border-live',
};

export function Banner({ tone = 'info', children, action }: { tone?: Tone; children: ReactNode; action?: ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${tones[tone]}`}
    >
      <span>{children}</span>
      {action}
    </div>
  );
}
