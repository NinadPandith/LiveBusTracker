import { describe, expect, it } from 'vitest';
import { gpsQuality, sendIntervalMs, shouldRecord } from './tracking';

describe('send cadence (PRD R3)', () => {
  it('5 s while moving, 30 s when still', () => {
    expect(sendIntervalMs(8)).toBe(5000);
    expect(sendIntervalMs(0.3)).toBe(30000);
    expect(sendIntervalMs(null)).toBe(5000);
  });
  it('records the first fix, then waits for the interval', () => {
    expect(shouldRecord(null, 1000, 0)).toBe(true);
    expect(shouldRecord(0, 4000, 8)).toBe(false);
    expect(shouldRecord(0, 5000, 8)).toBe(true);
    expect(shouldRecord(0, 20000, 0)).toBe(false);
    expect(shouldRecord(0, 30000, 0)).toBe(true);
  });
  it('GPS quality follows the server accuracy filter', () => {
    expect(gpsQuality(12)).toBe('good');
    expect(gpsQuality(80)).toBe('weak');
    expect(gpsQuality(undefined)).toBe('none');
  });
});
