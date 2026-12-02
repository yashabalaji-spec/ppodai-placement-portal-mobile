import assert from 'node:assert/strict';
import test from 'node:test';
import { URL } from 'node:url';
import {
  MockSmsOtpProvider,
  Msg91OtpProvider,
  SmsOtpProviderError,
} from '../domain/smsOtpProvider.js';

test('MSG91 sends OTP with the server-side auth header and approved template', async () => {
  let observedUrl: URL | undefined;
  let observedInit: { method: string; headers: Record<string, string>; body?: string } | undefined;
  const provider = new Msg91OtpProvider(
    'test-auth-key',
    'approved-template',
    async (url, init) => {
      observedUrl = url;
      observedInit = {
        method: init.method,
        headers: init.headers,
        body: init.body,
      };
      return { statusCode: 200, body: JSON.stringify({ type: 'success' }) };
    },
  );

  await provider.sendOtp('+91 98765-43210');

  assert.equal(observedUrl?.origin, 'https://control.msg91.com');
  assert.equal(observedUrl?.pathname, '/api/v5/otp');
  assert.equal(observedUrl?.searchParams.get('template_id'), 'approved-template');
  assert.equal(observedUrl?.searchParams.get('mobile'), '919876543210');
  assert.equal(observedUrl?.searchParams.has('authkey'), false);
  assert.equal(observedInit?.method, 'POST');
  assert.equal(observedInit?.headers.authkey, 'test-auth-key');
});

test('MSG91 resends the existing OTP and verifies only through the provider', async () => {
  const requests: Array<{
    url: URL;
    init: { method: string; headers: Record<string, string>; body?: string };
  }> = [];
  const provider = new Msg91OtpProvider(
    'test-auth-key',
    'approved-template',
    async (url, init) => {
      requests.push({
        url,
        init: {
          method: init.method,
          headers: init.headers,
          body: init.body,
        },
      });
      return { statusCode: 200, body: JSON.stringify({ type: 'success' }) };
    },
  );

  await provider.resendOtp('+919876543210');
  assert.equal(requests[0]?.url.pathname, '/api/v5/otp/retry');
  assert.equal(requests[0]?.url.searchParams.get('retrytype'), 'text');
  assert.equal(requests[0]?.init?.method, 'POST');

  assert.equal(await provider.verifyOtp('+919876543210', '123456'), true);
  assert.equal(requests[1]?.url.pathname, '/api/v5/otp/verify');
  assert.equal(requests[1]?.url.searchParams.get('otp'), '123456');
  assert.equal(requests[1]?.init?.method, 'GET');
  assert.equal(await provider.verifyOtp('+919876543210', 'not-an-otp'), false);
  assert.equal(requests.length, 2);
});

test('MSG91 failures are safe and never include credentials or OTP values', async () => {
  const provider = new Msg91OtpProvider(
    'sensitive-auth-key',
    'approved-template',
    async () => ({ statusCode: 503, body: 'provider error' }),
  );

  await assert.rejects(
    () => provider.sendOtp('+919876543210'),
    (error: unknown) => {
      assert.ok(error instanceof SmsOtpProviderError);
      assert.doesNotMatch(error.message, /sensitive-auth-key|9876543210/);
      return true;
    },
  );
});

test('MSG91 request timeouts fail closed with a sanitized provider error', async () => {
  const provider = new Msg91OtpProvider(
    'test-auth-key',
    'approved-template',
    async (_url, init) => {
      assert.equal(init.timeoutMs, 1);
      throw new Error('request timed out');
    },
    1,
  );

  await assert.rejects(
    () => provider.sendOtp('+919876543210'),
    SmsOtpProviderError,
  );
});

test('mock SMS verification is deterministic for tests and does not send OTPs', async () => {
  const provider = new MockSmsOtpProvider();

  await provider.sendOtp('+919876543210');
  await provider.resendOtp('+919876543210');
  assert.equal(await provider.verifyOtp('+919876543210', '000000'), true);
  assert.equal(await provider.verifyOtp('+919876543210', '123456'), false);
});
