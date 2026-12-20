import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { HttpError } from './errorHandler.js';

const allowedOrigins = new Set(
  env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

/**
 * Origin / Sec-Fetch-Site / Referer CSRF defense for cookie-authenticated endpoints (refresh/logout).
 */
export const csrfOriginCheck: RequestHandler = (req, _res, next) => {
  if (env.NODE_ENV === 'test') {
    next();
    return;
  }

  // Modern browsers send Sec-Fetch-Site on all state-changing requests
  const fetchSite = req.header('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    next(new HttpError(403, 'CSRF_ORIGIN_DENIED', 'Cross-site request is not permitted'));
    return;
  }

  const origin = req.header('origin');
  if (origin) {
    if (!allowedOrigins.has(origin)) {
      next(new HttpError(403, 'CSRF_ORIGIN_DENIED', 'Request origin is not permitted'));
      return;
    }
    next();
    return;
  }

  // Fallback to Referer origin validation when Origin is omitted
  const referer = req.header('referer');
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!allowedOrigins.has(refOrigin)) {
        next(new HttpError(403, 'CSRF_ORIGIN_DENIED', 'Request referer is not permitted'));
        return;
      }
    } catch {
      next(new HttpError(403, 'CSRF_ORIGIN_DENIED', 'Invalid request referer'));
      return;
    }
  }

  next();
};
