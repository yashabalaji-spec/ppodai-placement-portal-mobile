import { describe, expect, it, vi } from 'vitest';
import type { Transporter } from 'nodemailer';
import type { Pool } from 'pg';
import {
  processNextEmailDelivery,
  scheduleDriveReminders,
  startNotificationWorker,
} from '../src/notification-worker.js';
import { enqueueEmailDelivery } from '../src/emailQueue.js';

function fakeTransport(sendMail: ReturnType<typeof vi.fn>): Transporter {
  return { sendMail } as unknown as Transporter;
}

describe('PostgreSQL notification email worker', () => {
  it('claims and sends queued email using active notification delivery fields', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({
        rows: [{
          id: 'delivery-1',
          email: 'student@example.invalid',
          title: 'Placement notice',
          body: 'A new notice is available.',
          attempt_count: 1,
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const sendMail = vi.fn().mockResolvedValue({ messageId: '<message@example.invalid>' });
    const processed = await processNextEmailDelivery(
      { query } as unknown as Pick<Pool, 'query'>,
      fakeTransport(sendMail),
      'noreply@example.invalid',
    );
    expect(processed).toBe(true);
    expect(sendMail).toHaveBeenCalledWith({
      from: 'noreply@example.invalid',
      to: 'student@example.invalid',
      subject: 'Placement notice',
      text: 'A new notice is available.',
    });
    expect(query.mock.calls[0][0]).toContain('notification_deliveries');
    expect(query.mock.calls[1][0]).toContain("status = 'sent'");
  });

  it('requeues failed delivery with backoff and marks the fifth failure terminal', async () => {
    for (const [attempt, expectedStatus] of [[1, 'queued'], [5, 'failed']] as const) {
      const query = vi.fn()
        .mockResolvedValueOnce({
          rows: [{
            id: `delivery-${attempt}`,
            email: 'student@example.invalid',
            title: 'Notice',
            body: 'Body',
            attempt_count: attempt,
          }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 });
      const sendMail = vi.fn().mockRejectedValue(new Error('SMTP auth secret must not log'));
      await expect(processNextEmailDelivery(
        { query } as unknown as Pick<Pool, 'query'>,
        fakeTransport(sendMail),
        'noreply@example.invalid',
      )).resolves.toBe(true);
      expect(query.mock.calls[1][1]).toEqual([
        `delivery-${attempt}`,
        expectedStatus,
        attempt === 1 ? 60 : 900,
      ]);
    }
  });

  it('uses a unique PostgreSQL recipient delivery key to avoid duplicate email jobs', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    await enqueueEmailDelivery(
      { query } as never,
      'notification-1',
      'student-1',
    );
    expect(query.mock.calls[0][0]).toContain('ON CONFLICT (notification_id, recipient_user_id)');
    expect(query.mock.calls[0][1]).toEqual([
      expect.any(String),
      'notification-1',
      'student-1',
    ]);
  });

  it('schedules due reminders against active PostgreSQL schema and is idempotent', async () => {
    const clientQuery = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: null })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: null });
    const connect = vi.fn().mockResolvedValue({
      query: clientQuery,
      release: vi.fn(),
    });
    const query = vi.fn().mockResolvedValueOnce({
      rows: [{
        drive_id: 'drive-1',
        user_id: 'student-1',
        company_name: 'Example Co',
        role_title: 'Engineer',
        closes_at: new Date('2026-12-30T12:00:00.000Z'),
        reminder_hours: 24,
        email_enabled: true,
        in_app_enabled: true,
        email: 'student@example.invalid',
      }],
      rowCount: 1,
    });
    const scheduled = await scheduleDriveReminders(
      { query, connect } as unknown as Pick<Pool, 'query' | 'connect'>,
    );
    expect(scheduled).toBe(0);
    expect(query.mock.calls[0][0]).toContain('JOIN reminder_policies');
    expect(query.mock.calls[0][0]).toContain('placement_registrations');
    expect(clientQuery.mock.calls[1][0]).toContain('ON CONFLICT (drive_id, student_user_id, reminder_hours)');
  });

  it('starts only with SMTP configured and stops cleanly on shutdown', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const pool = { query, connect: vi.fn() } as unknown as Pick<Pool, 'query' | 'connect'>;
    expect(startNotificationWorker(pool, undefined, 'noreply@example.invalid')).toBeUndefined();
    expect(query).not.toHaveBeenCalled();
    const worker = startNotificationWorker(
      pool,
      fakeTransport(vi.fn()),
      'noreply@example.invalid',
    );
    expect(worker).toBeDefined();
    await new Promise(resolve => setTimeout(resolve, 5));
    await worker!.stop();
    expect(query).toHaveBeenCalled();
  });
});
