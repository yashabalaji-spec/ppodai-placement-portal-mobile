import { ApiClient } from './ApiClient';
import { ApiError } from './ApiError';

function jsonResponse(status: number, payload: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => payload,
  } as Response;
}

describe('ApiClient', () => {
  it('sends JSON requests with a bearer token and joins the API base URL', async () => {
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    const client = new ApiClient('https://mobile.example.invalid/api/v1/', 1000, fetchMock);

    await expect(
      client.request<{ ok: boolean }>('/me', {
        method: 'POST',
        accessToken: 'access-token',
        body: { value: 3 },
      }),
    ).resolves.toEqual({ ok: true });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://mobile.example.invalid/api/v1/me',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer access-token',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({ value: 3 }),
      }),
    );
  });

  it('maps structured backend failures to ApiError', async () => {
    const client = new ApiClient(
      'https://mobile.example.invalid/api/v1',
      1000,
      jest.fn().mockResolvedValue(
        jsonResponse(401, {
          error: { code: 'invalid_credentials', message: 'Invalid ID or password.' },
        }),
      ),
    );

    await expect(client.request('auth/login', { method: 'POST' })).rejects.toMatchObject({
      status: 401,
      code: 'invalid_credentials',
      message: 'Invalid ID or password.',
    });
  });

  it('returns a consistent error for network failures and timeouts', async () => {
    const offlineClient = new ApiClient(
      'https://mobile.example.invalid/api/v1',
      1000,
      jest.fn().mockRejectedValue(new Error('network detail')),
    );
    await expect(offlineClient.request('health')).rejects.toBeInstanceOf(ApiError);
    await expect(offlineClient.request('health')).rejects.toMatchObject({
      code: 'network_error',
      status: 0,
    });

    const timeoutClient = new ApiClient(
      'https://mobile.example.invalid/api/v1',
      1,
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    );
    await expect(timeoutClient.request('health')).rejects.toMatchObject({
      code: 'request_timeout',
      status: 0,
    });
  });
});
