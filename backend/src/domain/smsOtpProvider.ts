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

type FetchImplementation = typeof fetch;

type Msg91Response = {
  type?: unknown;
};

const MSG91_API_BASE_URL = 'https://control.msg91.com/api/v5/otp';
const DEFAULT_TIMEOUT_MS = 8_000;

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
    private readonly fetchImplementation: FetchImplementation = fetch,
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
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImplementation(url, {
        method,
        headers: {
          authkey: this.authKey,
          Accept: 'application/json',
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(method === 'POST' ? { body: JSON.stringify({}) } : {}),
        signal: controller.signal,
      });
      if (!response.ok) {
        if (isVerification && (response.status === 400 || response.status === 422)) {
          return false;
        }
        throw new SmsOtpProviderError();
      }

      const payload: unknown = await response.json();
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
    } finally {
      clearTimeout(timeout);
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
