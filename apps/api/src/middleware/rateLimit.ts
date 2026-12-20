import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const skipInTest = () => env.NODE_ENV === 'test';

export const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please wait and retry.' } },
});

export const authEmailRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    skipInTest() ||
    !(req.body && typeof req.body === 'object' && typeof req.body.email === 'string'),
  keyGenerator: (req) => `email:${String(req.body.email).trim().toLowerCase().slice(0, 120)}`,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts for this account. Please wait and retry.' } },
});

export const scanRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  keyGenerator: (req) => req.user?.id ?? req.ip ?? 'unknown',
  message: { error: { code: 'SCAN_RATE_LIMITED', message: 'Scan rate limit exceeded. Please try again later.' } },
});
