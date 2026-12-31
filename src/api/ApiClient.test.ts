import { ApiClient } from './ApiClient';
import { ApiError } from './ApiError';
import { registerAccessTokenRefresher } from '../auth/accessTokenRefresh';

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

  it('refreshes an expired access token once for concurrent requests and retries them', async () => {
    const fetchMock = jest.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const authorization = new Headers(init?.headers).get('Authorization');
      return Promise.resolve(
        authorization === 'Bearer new-access'
          ? jsonResponse(200, { ok: true })
          : jsonResponse(401, {
            error: { code: 'session_invalid', message: 'Session expired.' },
          }),
      );
    });
    const refresh = jest.fn().mockResolvedValue('new-access');
    const unregister = registerAccessTokenRefresher(refresh);
    const client = new ApiClient('https://mobile.example.invalid/api/v1', 1000, fetchMock);

    try {
      await expect(Promise.all([
        client.request('one', { accessToken: 'old-access' }),
        client.request('two', { accessToken: 'old-access' }),
      ])).resolves.toEqual([{ ok: true }, { ok: true }]);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      unregister();
    }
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
