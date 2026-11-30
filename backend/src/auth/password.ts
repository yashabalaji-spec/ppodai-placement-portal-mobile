import bcrypt from 'bcrypt';
import { HttpError } from '../errors.js';

const BCRYPT_COST = 12;

export function validatePassword(password: string): void {
  if (password.length < 12 || password.length > 128) {
    throw new HttpError(
      400,
      'invalid_password',
      'Password must be between 12 and 128 characters.',
    );
  }
}

export async function hashPassword(password: string): Promise<string> {
  validatePassword(password);
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}
