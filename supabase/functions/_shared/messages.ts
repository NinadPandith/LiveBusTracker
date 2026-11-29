/**
 * Notification strings for send-alerts. Copied from
 * packages/shared/i18n/en.json (notif.*) because Edge Functions are bundled
 * on their own; packages/shared/src/messages-sync.test.ts fails if they drift.
 */
export const messages = {
  'notif.near.title': '{bus} is {min} min away',
  'notif.near.body': 'Heading to {stop}. Leave now to catch it.',
  'notif.delay.title': '{bus} is running late',
  'notif.delay.body': "Last seen {min} min ago. We'll alert you when it moves.",
} as const;

export type NotificationKey = keyof typeof messages;

/** Fill {placeholders}; cut to the Content Guidelines limits (title 30, body 70). */
export function notificationText(
  key: NotificationKey,
  vars: Record<string, string | number>,
  max: number,
): string {
  const text = messages[key].replace(/\{(\w+)\}/g, (m, name: string) =>
    name in vars ? String(vars[name]) : m,
  );
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
