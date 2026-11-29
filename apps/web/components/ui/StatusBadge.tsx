import { t, type BusStatus } from '@bus/shared';

export type BadgeStatus = BusStatus | 'off_route';

const style: Record<BadgeStatus, string> = {
  live: 'bg-live-bg text-live',
  delayed: 'bg-delayed-bg text-delayed',
  offline: 'bg-offline-bg text-offline',
  off_route: 'bg-danger-bg text-danger',
};

const label: Record<BadgeStatus, string> = {
  live: t('status.live'),
  delayed: t('status.delayed'),
  offline: t('status.offline'),
  off_route: t('status.offRoute'),
};

/** Status is always text + icon + colour, never colour alone (Content Guidelines). */
export function StatusIcon({ status }: { status: BadgeStatus }) {
  if (status === 'live') {
    return (
      <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10">
        <circle cx="5" cy="5" r="4.5" fill="currentColor" />
      </svg>
    );
  }
  if (status === 'delayed') {
    return (
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="6" cy="6" r="5" />
        <path d="M6 3v3.2l2 1.3" />
      </svg>
    );
  }
  if (status === 'off_route') {
    return (
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
        <path d="M6 .8 11.4 10.6H.6z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.6">
      <circle cx="5" cy="5" r="4" />
    </svg>
  );
}

export function StatusBadge({ status, text }: { status: BadgeStatus; text?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium ${style[status]}`}>
      <StatusIcon status={status} />
      {text ?? label[status]}
    </span>
  );
}

export function badgeStatus(bus: { status: BusStatus; off_route: boolean }): BadgeStatus {
  return bus.off_route && bus.status !== 'offline' ? 'off_route' : bus.status;
}
