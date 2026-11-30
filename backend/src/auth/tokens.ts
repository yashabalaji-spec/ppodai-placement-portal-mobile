import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { HttpError } from '../errors.js';

const ACCESS_TOKEN_ISSUER = 'ppodai-mobile-api';
const ACCESS_TOKEN_AUDIENCE = 'ppodai-mobile-app';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export type AccessClaims = {
  userId: string;
  sessionId: string;
};

export function createOpaqueRefreshToken(sessionId: string): string {
  return `${sessionId}.${randomBytes(32).toString('base64url')}`;
}

export function parseRefreshToken(token: string): { sessionId: string } | undefined {
  const match = token.match(
    /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/i,
  );
  const sessionId = match?.[1];
  return sessionId ? { sessionId } : undefined;
}

export function hashOpaqueToken(token: string, pepper: string): string {
  return createHmac('sha256', pepper).update(token).digest('hex');
}

export function signAccessToken(
  userId: string,
  sessionId: string,
  secret: string,
  now: Date,
): string {
  const issuedAt = Math.floor(now.getTime() / 1000);
  return jwt.sign(
    { sid: sessionId, iat: issuedAt },
    secret,
    {
      algorithm: 'HS256',
      subject: userId,
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      jwtid: randomUUID(),
    },
  );
}

export function verifyAccessToken(
  token: string,
  secret: string,
  now: Date,
): AccessClaims {
  try {
    const claims = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      clockTimestamp: Math.floor(now.getTime() / 1000),
    });

    if (
      typeof claims === 'string' ||
      typeof claims.sub !== 'string' ||
      typeof claims.sid !== 'string'
    ) {
      throw new Error('Invalid claims');
    }

    return { userId: claims.sub, sessionId: claims.sid };
  } catch {
    throw new HttpError(401, 'session_invalid', 'Session is invalid or expired. Sign in again.');
  }
}
