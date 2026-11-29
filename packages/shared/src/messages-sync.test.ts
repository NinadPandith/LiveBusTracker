import { describe, expect, it } from 'vitest';
import en from '../i18n/en.json';
import { messages, notificationText } from '../../../supabase/functions/_shared/messages';

// send-alerts keeps its own copy of the notification strings (Edge Functions
// are bundled alone). This fails if the copies drift.
describe('Edge Function notification strings', () => {
  it('match en.json', () => {
    for (const [key, value] of Object.entries(messages)) {
      expect((en as Record<string, string>)[key], key).toBe(value);
    }
  });

  it('fit the lock-screen limits for a typical bus and stop', () => {
    const vars = { bus: 'Girls Hostel', stop: 'Sports Ground', min: 10 };
    expect(notificationText('notif.near.title', vars, 30).length).toBeLessThanOrEqual(30);
    expect(notificationText('notif.near.body', vars, 70).length).toBeLessThanOrEqual(70);
    expect(notificationText('notif.delay.body', vars, 70)).toBe("Last seen 10 min ago. We'll alert you when it moves.");
  });
});
