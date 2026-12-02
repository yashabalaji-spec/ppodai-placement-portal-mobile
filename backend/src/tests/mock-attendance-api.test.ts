import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import test from 'node:test';
import { AuthError, type AuthUser } from '../auth-service.js';
import { MockAttendanceService } from '../domain/mockAttendanceService.js';
import { createMockAttendanceRouter } from '../mock-attendance-api.js';

const USERS: Record<string, AuthUser> = {
  pcc: {
    id: '00000000-0000-4000-8000-000000000001',
    identifier: 'pcc-test',
    displayName: 'PCC Test',
    role: 'pcc',
    departmentCode: null,
  },
  hod: {
    id: '00000000-0000-4000-8000-000000000002',
    identifier: 'hod-test',
    displayName: 'HOD Test',
    role: 'hod',
    departmentCode: 'CSE',
  },
  student: {
    id: '00000000-0000-4000-8000-000000000003',
    identifier: 'student-test',
    displayName: 'Student Test',
    role: 'student',
    departmentCode: 'CSE',
  },
};

test('mock attendance protects roles, scopes HOD reads, and rejects duplicate barcode scans', async () => {
  const service = new MockAttendanceService();
  const app = express();
  app.use(express.json());
  app.use('/attendance', createMockAttendanceRouter({
    authenticate: async (token: string) => {
      const user = USERS[token];
      if (!user) throw new AuthError(401, 'invalid_session', 'Unknown test token.');
      return user;
    },
  }, service));
  app.use((
    error: unknown,
    _request: express.Request,
    response: express.Response,
    _next: express.NextFunction,
  ) => {
    const status = error instanceof AuthError ? error.status : 500;
    response.status(status).json({ code: error instanceof AuthError ? error.code : 'test_error' });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/attendance`;
  const headers = (token: string) => ({ Authorization: `Bearer ${token}` });

  try {
    const denied = await fetch(`${baseUrl}/drives`, { headers: headers('student') });
    assert.equal(denied.status, 403);

    const scoped = await fetch(`${baseUrl}/drives/DEMO-DRIVE-001/attendance`, {
      headers: headers('hod'),
    });
    assert.equal(scoped.status, 200);
    const scopedPayload = await scoped.json() as { records: Array<{ department: string }> };
    assert.deepEqual(scopedPayload.records.map((record) => record.department), ['CSE']);

    const cseRecord = service.list('DEMO-DRIVE-001').find((record) => record.department === 'CSE');
    const iseRecord = service.list('DEMO-DRIVE-001').find((record) => record.department === 'ISE');
    assert.ok(cseRecord);
    assert.ok(iseRecord);
    const crossDepartmentEdit = await fetch(`${baseUrl}/attendance/${iseRecord.id}`, {
      method: 'PATCH',
      headers: { ...headers('hod'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'no', reason: 'Corrected after verification' }),
    });
    assert.equal(crossDepartmentEdit.status, 403);

    const scanUrl = `${baseUrl}/drives/DEMO-DRIVE-001/attendance/scans`;
    const scanRequest = () => fetch(scanUrl, {
      method: 'POST',
      headers: { ...headers('pcc'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ barcode: cseRecord.barcode }),
    });
    const firstScan = await scanRequest();
    assert.equal(firstScan.status, 201);
    const duplicateScan = await scanRequest();
    assert.equal(duplicateScan.status, 409);

    const report = await fetch(
      `${baseUrl}/drives/DEMO-DRIVE-001/attendance/export.xlsx`,
      { headers: headers('pcc') },
    );
    assert.equal(report.status, 200);
    assert.equal(Buffer.from(await report.arrayBuffer()).subarray(0, 2).toString('hex'), '504b');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
