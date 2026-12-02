import { request as httpsRequest } from 'node:https';
import { URL } from 'node:url';

export interface SmsOtpProvider {
  sendOtp(phone: string): Promise<void>;
  resendOtp(phone: string): Promise<void>;
  verifyOtp(phone: string, otp: string): Promise<boolean>;
}

export class SmsOtpProviderError extends Error {
  constructor() {
    super('SMS verification is temporarily unavailable. Try again later.');
    this.name = 'SmsOtpProviderError';
  }
}

type Msg91HttpRequest = (
  url: URL,
  options: {
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
  },
) => Promise<{ statusCode: number; body: string }>;

type Msg91Response = {
  type?: unknown;
};

const MSG91_API_BASE_URL = 'https://control.msg91.com/api/v5/otp';
const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 16_384;

function requestOverHttps(
  url: URL,
  options: {
    method: 'GET' | 'POST';
    headers: Record<string, string>;
    body?: string;
    timeoutMs: number;
  },
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpsRequest(
      url,
      {
        method: options.method,
        headers: options.headers,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let responseBytes = 0;
        response.on('data', (chunk: Buffer | string) => {
          const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          responseBytes += value.length;
          if (responseBytes > MAX_RESPONSE_BYTES) {
            request.destroy(new Error('Provider response exceeded size limit.'));
            return;
          }
          chunks.push(value);
        });
        response.on('end', () => {
          resolve({
            statusCode: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        response.on('error', reject);
      },
    );
    const timeout = setTimeout(
      () => request.destroy(new Error('Provider request timed out.')),
      options.timeoutMs,
    );
    request.on('close', () => clearTimeout(timeout));
    request.on('error', reject);
    if (options.body) request.write(options.body);
    request.end();
  });
}

function normalizeMobile(phone: string): string {
  const normalized = phone.replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{9,14}$/.test(normalized)) {
    throw new SmsOtpProviderError();
  }
  return normalized.slice(1);
}

function isSuccessResponse(value: unknown): value is Msg91Response {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    (value as Msg91Response).type === 'success'
  );
}

export class Msg91OtpProvider implements SmsOtpProvider {
  constructor(
    private readonly authKey: string,
    private readonly templateId: string,
    private readonly requestImplementation: Msg91HttpRequest = requestOverHttps,
    private readonly timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    if (!authKey.trim() || !templateId.trim()) {
      throw new Error('MSG91 OTP configuration is incomplete.');
    }
  }

  async sendOtp(phone: string): Promise<void> {
    await this.request('', {
      template_id: this.templateId,
      mobile: normalizeMobile(phone),
      otp_length: '6',
      otp_expiry: '10',
    }, 'POST');
  }

  async resendOtp(phone: string): Promise<void> {
    await this.request('/retry', {
      retrytype: 'text',
      mobile: normalizeMobile(phone),
    }, 'POST');
  }

  async verifyOtp(phone: string, otp: string): Promise<boolean> {
    if (!/^\d{6}$/.test(otp)) {
      return false;
    }
    return this.request('/verify', {
      otp,
      mobile: normalizeMobile(phone),
    }, 'GET', true);
  }

  private async request(
    endpoint: string,
    parameters: Record<string, string>,
    method: 'GET' | 'POST',
    isVerification = false,
  ): Promise<boolean> {
    const url = new URL(`${MSG91_API_BASE_URL}${endpoint}`);
    Object.entries(parameters).forEach(([key, value]) => {
      url.searchParams.set(key, value);
    });
    try {
      const response = await this.requestImplementation(url, {
        method,
        headers: {
          authkey: this.authKey,
          Accept: 'application/json',
          ...(method === 'POST'
            ? {
              'Content-Type': 'application/json',
              'Content-Length': String(Buffer.byteLength('{}')),
            }
            : {}),
        },
        ...(method === 'POST' ? { body: JSON.stringify({}) } : {}),
        timeoutMs: this.timeoutMs,
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        if (isVerification && (response.statusCode === 400 || response.statusCode === 422)) {
          return false;
        }
        throw new SmsOtpProviderError();
      }

      const payload: unknown = JSON.parse(response.body);
      if (!isSuccessResponse(payload)) {
        if (isVerification) {
          return false;
        }
        throw new SmsOtpProviderError();
      }
      return true;
    } catch (error) {
      if (error instanceof SmsOtpProviderError) {
        throw error;
      }
      throw new SmsOtpProviderError();
    }
  }
}

export class MockSmsOtpProvider implements SmsOtpProvider {
  constructor() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('The mock SMS provider cannot be used in production.');
    }
  }

  async sendOtp(_phone: string): Promise<void> {}

  async resendOtp(_phone: string): Promise<void> {}

  async verifyOtp(_phone: string, otp: string): Promise<boolean> {
    return otp === '000000';
  }
}
