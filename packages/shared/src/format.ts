import { CLOCK_TIME_OVER_MIN } from './constants';
import { etaMinutes, type Eta } from './eta';
import { t } from './i18n';

/** "8:05 am" in the organisation's timezone (Content Guidelines). */
export function formatClock(date: Date, timeZone = 'Asia/Kolkata'): string {
  const parts = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '';
  const period = (parts.find((p) => p.type === 'dayPeriod')?.value ?? '').toLowerCase();
  return `${Number(hour)}:${minute} ${period.replace(/\./g, '')}`.trim();
}

/**
 * ETA text: "6 min", "Arriving", "~8 min" when the bus is delayed, and a clock
 * time ("at 4:45 pm") when it is more than an hour away.
 */
export function formatEta(
  eta: Extract<Eta, { kind: 'eta' }>,
  now: Date = new Date(),
  timeZone?: string,
): string {
  if (eta.arriving) return t('common.arriving');
  const min = etaMinutes(eta.seconds);
  let text: string;
  if (min > CLOCK_TIME_OVER_MIN) {
    text = t('common.atTime', { time: formatClock(new Date(now.getTime() + eta.seconds * 1000), timeZone) });
  } else {
    text = t('common.min', { min });
  }
  return eta.uncertain ? `~${text}` : text;
}

/** "20 s ago" under a minute, then "3 min ago". */
export function formatAgo(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return t('common.secondsAgo', { s });
  return t('common.minutesAgo', { min: Math.floor(s / 60) });
}

/** "45 min" style elapsed for the driver ("1 h 5 min" past an hour). */
export function formatDuration(seconds: number): string {
  // Never "0 min": a trip that just started reads "1 min".
  const totalMin = Math.max(1, Math.floor(seconds / 60));
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** "400 m" under 1 km, then "1.2 km". */
export function formatDistance(metres: number): string {
  if (metres < 1000) return t('common.metres', { m: Math.round(metres) });
  return t('common.km', { km: (metres / 1000).toFixed(1) });
}

/** "•••••• 4821": admins see only the last 4 digits in lists. */
export function maskPhone(phone: string): string {
  return `•••••• ${phone.slice(-4)}`;
}

/** Normalise a 10-digit Indian mobile to +91XXXXXXXXXX, or null if invalid. */
export function normaliseIndianPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (!/^[6-9]\d{9}$/.test(local)) return null;
  return `+91${local}`;
}

/** Turn an organisation name into a link slug: "ABC College" → "abc-college". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}
