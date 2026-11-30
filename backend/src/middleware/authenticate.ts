import type { RequestHandler } from 'express';
import { AuthService } from '../auth/service.js';
import { HttpError } from '../errors.js';
import { asyncRoute } from './asyncRoute.js';

export function createAuthenticate(authService: AuthService): RequestHandler {
  return asyncRoute(async (request, _response, next) => {
    const authorization = request.header('authorization');
    const match = authorization?.match(/^Bearer ([A-Za-z0-9._-]+)$/);
    if (!match) {
      throw new HttpError(401, 'authentication_required', 'Authentication is required.');
    }

    const accessToken = match[1];
    if (!accessToken) {
      throw new HttpError(401, 'authentication_required', 'Authentication is required.');
    }

    request.authContext = await authService.authenticate(accessToken);
    next();
  });
}
