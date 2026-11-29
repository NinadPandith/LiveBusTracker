/** localStorage that never throws (private mode, blocked storage, SSR). */
export function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable: the app still works, it just won't remember
  }
}

export const keys = {
  stop: (slug: string) => `bus:stop:${slug}`,
  alert: (slug: string) => `bus:alert:${slug}`,
  installDismissed: 'bus:install-dismissed',
  adminOrg: 'bus:admin-org',
  driverQueue: 'bus:driver-queue',
  driverLast: 'bus:driver-last',
};
