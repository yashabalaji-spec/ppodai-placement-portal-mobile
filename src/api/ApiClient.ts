import { ApiError } from './ApiError';

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  accessToken?: string;
};

type ApiErrorResponse = {
  error?: {
    code?: string;
    message?: string;
  };
};

export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly requestTimeoutMs = 10000,
    private readonly fetchImplementation: typeof fetch = fetch,
  ) {
    if (!baseUrl.trim()) {
      throw new Error('API base URL is required.');
    }
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);

    try {
      const response = await this.fetchImplementation(
        new URL(path.replace(/^\/+/, ''), this.baseUrl).toString(),
        {
          method: options.method ?? 'GET',
          headers: {
            Accept: 'application/json',
            ...(options.body === undefined
              ? {}
              : { 'Content-Type': 'application/json' }),
            ...(options.accessToken
              ? { Authorization: `Bearer ${options.accessToken}` }
              : {}),
          },
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: controller.signal as RequestInit['signal'],
        },
      );

      if (response.status === 204) {
        return undefined as T;
      }

      const payload = (await response.json().catch(() => null)) as
        | (T & ApiErrorResponse)
        | null;
      if (!response.ok) {
        throw new ApiError(
          response.status,
          payload?.error?.code ?? 'request_failed',
          payload?.error?.message ?? 'The request could not be completed.',
        );
      }
      if (payload === null) {
        throw new ApiError(502, 'invalid_response', 'The server returned an invalid response.');
      }
      return payload;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiError(0, 'request_timeout', 'The request timed out. Try again.');
      }
      throw new ApiError(0, 'network_error', 'Unable to connect. Check your connection and try again.');
    } finally {
      clearTimeout(timeout);
    }
  }
}
