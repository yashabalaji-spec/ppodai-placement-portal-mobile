import { describe, expect, it } from 'vitest';
import {
  formatIstDateTime,
  istLocalToUtc,
  registrationWindowStatus,
  validateReminderPolicy,
} from '../src/workflows/zipRules.js';

describe('ZIP placement rules', () => {
  it('converts institution-facing IST local time safely', () => {
    expect(istLocalToUtc('2026-12-10T23:59:00')?.toISOString())
      .toBe('2026-12-10T18:29:00.000Z');
    expect(formatIstDateTime('2026-12-10T23:59:00')).toContain('IST');
  });

  it('rejects invalid local dates', () => {
    expect(istLocalToUtc('2026-02-30T10:00:00')).toBeNull();
  });

  it('enforces opening and closing boundaries', () => {
    expect(registrationWindowStatus(
      '2026-12-10T09:00:00',
      '2026-12-10T18:00:00',
      new Date('2026-12-10T03:29:59.000Z'),
    )).toBe('before_open');
    expect(registrationWindowStatus(
      '2026-12-10T09:00:00',
      '2026-12-10T18:00:00',
      new Date('2026-12-10T12:30:00.000Z'),
    )).toBe('open');
    expect(registrationWindowStatus(
      '2026-12-10T09:00:00',
      '2026-12-10T18:00:00',
      new Date('2026-12-10T12:30:00.001Z'),
    )).toBe('closed');
  });

  it('accepts only 24, 6, or 2 hour reminders and at most three', () => {
    expect(validateReminderPolicy(3, [24, 6, 2])).toBeNull();
    expect(validateReminderPolicy(2, [24, 6, 2])).toContain('cannot exceed');
    expect(validateReminderPolicy(3, [24, 24])).toContain('unique');
    expect(validateReminderPolicy(4, [24])).toContain('0 to 3');
  });
});
