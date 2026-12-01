import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

export type EncryptedValue = {
  ciphertext: Buffer;
  nonce: Buffer;
  tag: Buffer;
};

export function createResetCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hashResetCode(
  userId: string,
  code: string,
  hmacKey: Buffer,
): string {
  return createHmac('sha256', hmacKey)
    .update(`${userId}:${code}`)
    .digest('hex');
}

export function matchesResetCode(
  expectedHash: string,
  userId: string,
  code: string,
  hmacKey: Buffer,
): boolean {
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = Buffer.from(hashResetCode(userId, code, hmacKey), 'hex');
  return (
    expected.length === actual.length && timingSafeEqual(expected, actual)
  );
}

export function encryptResetCode(
  code: string,
  encryptionKey: Buffer,
): EncryptedValue {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(code, 'utf8'),
    cipher.final(),
  ]);
  return { ciphertext, nonce, tag: cipher.getAuthTag() };
}

export function decryptResetCode(
  value: EncryptedValue,
  encryptionKey: Buffer,
): string {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey, value.nonce);
  decipher.setAuthTag(value.tag);
  return Buffer.concat([
    decipher.update(value.ciphertext),
    decipher.final(),
  ]).toString('utf8');
}
