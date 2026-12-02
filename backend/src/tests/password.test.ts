import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, verifyPassword } from '../domain/password.js';

test('stores a one-way password hash and verifies only the matching password', async () => {
  const hash = await hashPassword('a secure passphrase with 12 chars');

  assert.match(hash, /^scrypt\$32768\$8\$1\$/);
  assert.notEqual(hash, 'a secure passphrase with 12 chars');
  assert.equal(await verifyPassword('a secure passphrase with 12 chars', hash), true);
  assert.equal(await verifyPassword('a different passphrase', hash), false);
  assert.equal(await verifyPassword('any passphrase', null), false);
});
