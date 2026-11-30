import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

export const requestContext: RequestHandler = (request, response, next) => {
  request.requestId = randomUUID();
  response.setHeader('X-Request-Id', request.requestId);
  const startedAt = Date.now();

  response.on('finish', () => {
    console.info(
      JSON.stringify({
        event: 'http_request',
        requestId: request.requestId,
        method: request.method,
        statusCode: response.statusCode,
        durationMs: Date.now() - startedAt,
      }),
    );
  });

  next();
};
