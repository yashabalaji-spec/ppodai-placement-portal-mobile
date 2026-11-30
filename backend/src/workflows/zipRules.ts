export type IstDateTimeParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export function parseIstDateTime(value: string): IstDateTimeParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const parts = {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    hour: Number(hour),
    minute: Number(minute),
  };
  const check = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour - 5, parts.minute - 30));
  if (Number.isNaN(check.getTime()) ||
      check.getUTCFullYear() !== parts.year ||
      check.getUTCMonth() + 1 !== parts.month ||
      check.getUTCDate() !== parts.day) {
    return null;
  }
  return parts;
}

export function istLocalToUtc(value: string): Date | null {
  const parts = parseIstDateTime(value);
  if (!parts) return null;
  const utc = new Date(Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour - 5,
    parts.minute - 30,
  ));
  return Number.isNaN(utc.getTime()) ? null : utc;
}

export function formatIstDateTime(value: string | Date): string {
  const date = typeof value === 'string' ? istLocalToUtc(value) : value;
  if (!date) return 'Invalid date';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date) + ' IST';
}

export function registrationWindowStatus(
  opensAt: string,
  closesAt: string,
  now = new Date(),
): 'before_open' | 'open' | 'closed' {
  const opens = istLocalToUtc(opensAt);
  const closes = istLocalToUtc(closesAt);
  if (!opens || !closes) return 'closed';
  if (now.getTime() < opens.getTime()) return 'before_open';
  if (now.getTime() > closes.getTime()) return 'closed';
  return 'open';
}

export const REMINDER_HOURS = [24, 6, 2] as const;

export function validateReminderPolicy(maxReminders: number, hours: number[]) {
  if (!Number.isInteger(maxReminders) || maxReminders < 0 || maxReminders > 3) {
    return 'Maximum reminders must be from 0 to 3.';
  }
  if (hours.some(hour => !(REMINDER_HOURS as readonly number[]).includes(hour))) {
    return 'Only 24-hour, 6-hour, and 2-hour reminders are allowed.';
  }
  if (new Set(hours).size !== hours.length) return 'Reminder hours must be unique.';
  if (hours.length > maxReminders) return 'Reminder hours cannot exceed the maximum reminder count.';
  return null;
}
