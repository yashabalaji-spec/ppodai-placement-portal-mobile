import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import {
  createResetCode,
  decryptResetCode,
  encryptResetCode,
  hashResetCode,
  matchesResetCode,
} from '../domain/otp.js';

test('generates six-digit reset codes and compares keyed digests safely', () => {
  const key = randomBytes(32);
  const code = createResetCode();
  const digest = hashResetCode('user-id', code, key);

  assert.match(code, /^\d{6}$/);
  assert.equal(matchesResetCode(digest, 'user-id', code, key), true);
  assert.equal(matchesResetCode(digest, 'another-user', code, key), false);
  const incorrectCode = code === '000000' ? '000001' : '000000';
  assert.equal(matchesResetCode(digest, 'user-id', incorrectCode, key), false);
});

test('encrypts the queued reset code for email delivery at rest', () => {
  const key = randomBytes(32);
  const encrypted = encryptResetCode('053821', key);

  assert.notEqual(encrypted.ciphertext.toString('utf8'), '053821');
  assert.equal(decryptResetCode(encrypted, key), '053821');
  assert.throws(() =>
    decryptResetCode(encrypted, randomBytes(32)),
  );
});
