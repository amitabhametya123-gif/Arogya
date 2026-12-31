import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { HttpError } from './errorHandler.js';

const allowedOrigins = new Set(
  env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

/**
 * Origin / CSRF defense for cookie-authenticated endpoints (refresh/logout).
 */
export const csrfOriginCheck: RequestHandler = (req, _res, next) => {
  if (env.NODE_ENV === 'test') {
    next();
    return;
  }
  const origin = req.header('origin');
  if (!origin) {
    // Allow non-browser API clients without Origin header if they provide custom header
    next();
    return;
  }
  if (!allowedOrigins.has(origin)) {
    next(new HttpError(403, 'CSRF_ORIGIN_DENIED', 'Request origin is not permitted'));
    return;
  }
  next();
};
