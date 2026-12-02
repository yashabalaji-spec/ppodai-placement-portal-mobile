import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const COST = 32_768;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 128 * 1024 * 1024;
const DUMMY_HASH =
  'scrypt$32768$8$1$4M36cUK7RxdIDfNLw0FhPg$Ro+YWgMha+N8fc+7e5sq+4dCw2wKbGTz3MJ6BqzHtkF7OghL54jQvGKHJjQjJ6aT5NViHst7XxBw5a4PnvPjA==';

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      {
        N: COST,
        r: BLOCK_SIZE,
        p: PARALLELIZATION,
        maxmem: MAX_MEMORY,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derivedKey = await deriveKey(password, salt);

  return [
    'scrypt',
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString('base64url'),
    derivedKey.toString('base64'),
  ].join('$');
}

export async function verifyPassword(
  password: string,
  encodedHash: string | null,
): Promise<boolean> {
  const value = encodedHash ?? DUMMY_HASH;
  const [algorithm, costText, blockText, parallelText, saltText, keyText] =
    value.split('$');

  if (
    algorithm !== 'scrypt' ||
    costText !== String(COST) ||
    blockText !== String(BLOCK_SIZE) ||
    parallelText !== String(PARALLELIZATION) ||
    !saltText ||
    !keyText
  ) {
    return false;
  }

  const salt = Buffer.from(saltText, 'base64url');
  const expectedKey = Buffer.from(keyText, 'base64');
  if (salt.length !== 16 || expectedKey.length !== KEY_LENGTH) {
    return false;
  }

  const actualKey = await deriveKey(password, salt);

  return timingSafeEqual(actualKey, expectedKey);
}
