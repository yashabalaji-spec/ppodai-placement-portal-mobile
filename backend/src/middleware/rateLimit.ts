import { hashOpaqueToken } from '../auth/tokens.js';
import type { AuthRepository } from '../auth/types.js';
import type { AppConfig } from '../config/env.js';
import { HttpError } from '../errors.js';
import { asyncRoute } from './asyncRoute.js';

function createRateLimiter(input: {
  repository: AuthRepository;
  config: AppConfig;
  scope: string;
  maxRequests: number;
  windowMs: number;
}) {
  return asyncRoute(async (request, response, next) => {
    const address = request.ip || request.socket.remoteAddress || 'unknown';
    const bucketHash = hashOpaqueToken(
      `${input.scope}:${address}`,
      input.config.tokenHashSecret,
    );
    let result: { allowed: boolean; retryAfterSeconds: number };
    try {
      result = await input.repository.consumeRateLimit(
        bucketHash,
        input.maxRequests,
        input.windowMs,
        new Date(),
      );
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'auth_rate_limit_failed',
          requestId: request.requestId,
          errorType: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
      throw new HttpError(
        503,
        'auth_unavailable',
        'Authentication service is temporarily unavailable.',
      );
    }
    if (!result.allowed) {
      response.setHeader('Retry-After', result.retryAfterSeconds);
      throw new HttpError(429, 'rate_limited', 'Too many requests. Try again later.');
    }
    next();
  });
}

export function createAuthRateLimiters(input: {
  repository: AuthRepository;
  config: AppConfig;
}) {
  return {
    login: createRateLimiter({
      ...input,
      scope: 'auth-login',
      maxRequests: input.config.loginRateLimit,
      windowMs: 15 * 60 * 1000,
    }),
    reset: createRateLimiter({
      ...input,
      scope: 'auth-password-reset',
      maxRequests: input.config.resetRateLimit,
      windowMs: 60 * 60 * 1000,
    }),
    resetCompletion: createRateLimiter({
      ...input,
      scope: 'auth-password-reset-complete',
      maxRequests: 10,
      windowMs: 15 * 60 * 1000,
    }),
  };
}
