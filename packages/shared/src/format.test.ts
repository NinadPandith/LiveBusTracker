import { describe, expect, it } from 'vitest';
import {
  formatAgo,
  formatClock,
  formatDistance,
  formatDuration,
  formatEta,
  maskPhone,
  normaliseIndianPhone,
  slugify,
} from './format';
import { t } from './i18n';

describe('Content Guidelines formatting', () => {
  const now = new Date('2026-12-01T10:00:00Z'); // 3:30 pm IST

  it('ETA: whole minutes rounded up', () => {
    expect(formatEta({ kind: 'eta', seconds: 324, arriving: false, uncertain: false }, now)).toBe('6 min');
  });
  it('ETA under 1 min is "Arriving"', () => {
    expect(formatEta({ kind: 'eta', seconds: 40, arriving: true, uncertain: false }, now)).toBe('Arriving');
  });
  it('uncertain ETA gets ~', () => {
    expect(formatEta({ kind: 'eta', seconds: 480, arriving: false, uncertain: true }, now)).toBe('~8 min');
  });
  it('ETA over 60 min becomes a clock time', () => {
    expect(formatEta({ kind: 'eta', seconds: 75 * 60, arriving: false, uncertain: false }, now)).toBe(
      'at 4:45 pm',
    );
  });
  it('clock: 12-hour, lowercase, no leading zero', () => {
    expect(formatClock(new Date('2026-12-01T02:35:00Z'))).toBe('8:05 am');
  });
  it('time since update', () => {
    expect(formatAgo(20)).toBe('20 s ago');
    expect(formatAgo(185)).toBe('3 min ago');
  });
  it('distance', () => {
    expect(formatDistance(400)).toBe('400 m');
    expect(formatDistance(1234)).toBe('1.2 km');
  });
  it('duration', () => {
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(65 * 60)).toBe('1 h 5 min');
    expect(formatDuration(20)).toBe('1 min');
  });
  it('phone masking shows last 4 digits', () => {
    expect(maskPhone('+919876544821')).toBe('•••••• 4821');
  });
  it('phone normalising', () => {
    expect(normaliseIndianPhone('98765 44821')).toBe('+919876544821');
    expect(normaliseIndianPhone('+91 98765-44821')).toBe('+919876544821');
    expect(normaliseIndianPhone('12345')).toBeNull();
  });
  it('slugify', () => {
    expect(slugify('ABC College of Engineering!')).toBe('abc-college-of-engineering');
  });
});

describe('i18n', () => {
  it('fills placeholders', () => {
    expect(t('rider.status.offline', { bus: 'Bus 3' })).toBe('Tracking lost for Bus 3');
  });
  it('leaves unknown placeholders visible rather than guessing', () => {
    expect(t('driver.msg.wrongPin')).toBe('Wrong PIN. {n} tries left.');
  });
});
