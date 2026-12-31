import { registerAccessTokenRefresher } from '../auth/accessTokenRefresh';
import { placementApi } from './placementApi';

function jsonResponse(status: number, payload: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => payload,
  } as Response;
}

describe('placementApi token refresh', () => {
  it('refreshes and retries requests after a session-invalid response', async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const authorization = new Headers(init?.headers).get('Authorization');
      return Promise.resolve(
        authorization === 'Bearer refreshed-access'
          ? jsonResponse(200, {
            profile: {
              userId: 'student-1',
              usn: '1GA-TEST',
              departmentCode: 'CSE',
            },
          })
          : jsonResponse(401, {
            error: { code: 'session_invalid', message: 'Session expired.' },
          }),
      );
    });
    globalThis.fetch = fetchMock as typeof fetch;
    const refresh = jest.fn().mockResolvedValue('refreshed-access');
    const unregister = registerAccessTokenRefresher(refresh);

    try {
      await expect(placementApi.getStudentProfile('expired-access')).resolves.toMatchObject({
        profile: {
          user_id: 'student-1',
          student_number: '1GA-TEST',
          department_code: 'CSE',
        },
      });
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      unregister();
      globalThis.fetch = originalFetch;
    }
  });
});

describe('HR API connections', () => {
  it('updates job status and requests a short-lived XLSX download link with the HR token', async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = jest.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(jsonResponse(200, {
        path: 'hr/exports/evaluations.xlsx/download/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        expiresAt: '2026-01-01T00:02:00.000Z',
      })),
    );
    globalThis.fetch = fetchMock as typeof fetch;

    try {
      await placementApi.updateHrJobStatus('hr-token', 'job-123', 'closed');
      await placementApi.createHrEvaluationDownloadLink('hr-token');

      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        expect.stringMatching(/\/hr\/jobs\/job-123\/status$/),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ status: 'closed' }),
          headers: expect.objectContaining({ Authorization: 'Bearer hr-token' }),
        }),
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        expect.stringMatching(/\/hr\/exports\/evaluations\.xlsx\/link$/),
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({ Authorization: 'Bearer hr-token' }),
        }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
