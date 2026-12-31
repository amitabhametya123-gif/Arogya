import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { HttpError } from './errorHandler.js';

export const ADMIN_SESSION_COOKIE = 'arogya_admin_session';
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const ADMIN_SESSION_TTL_JWT = '8h';

export interface AdminSessionPayload {
  sub: 'env-admin';
  role: 'ADMIN';
  email: string;
  type: 'admin_session';
}

export function getConfiguredAdmin(): { email: string; passwordHash: string } | null {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = env.ADMIN_PASSWORD_HASH?.trim();
  if (!email || !passwordHash) return null;
  if (!/^\$2[aby]\$\d{2}\$/.test(passwordHash)) return null;
  return { email, passwordHash };
}

function constantTimeEmailMatch(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input.trim().toLowerCase()).digest();
  const b = crypto.createHash('sha256').update(expected.trim().toLowerCase()).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function verifyAdminCredentials(email: string, password: string): Promise<boolean> {
  const configured = getConfiguredAdmin();
  if (!configured) return false;
  const emailOk = constantTimeEmailMatch(email, configured.email);
  // Always run bcrypt.compare even when email mismatches to avoid timing leaks
  const passwordOk = await bcrypt.compare(password, configured.passwordHash);
  return emailOk && passwordOk;
}

export function signAdminSessionToken(email: string): string {
  const payload: AdminSessionPayload = {
    sub: 'env-admin',
    role: 'ADMIN',
    email: email.trim().toLowerCase(),
    type: 'admin_session',
  };
  return jwt.sign(payload, env.ADMIN_SESSION_SECRET, {
    expiresIn: ADMIN_SESSION_TTL_JWT,
  });
}

export function verifyAdminSessionToken(token: string): AdminSessionPayload {
  const decoded = jwt.verify(token, env.ADMIN_SESSION_SECRET) as AdminSessionPayload;
  if (
    !decoded ||
    decoded.type !== 'admin_session' ||
    decoded.sub !== 'env-admin' ||
    decoded.role !== 'ADMIN' ||
    !decoded.email
  ) {
    throw new Error('Invalid admin session token');
  }
  return decoded;
}

export function setAdminSessionCookie(res: Response, token: string): void {
  res.cookie(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/api/v1/admin',
    maxAge: ADMIN_SESSION_TTL_MS,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

export function clearAdminSessionCookie(res: Response): void {
  res.clearCookie(ADMIN_SESSION_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/api/v1/admin',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

export const adminLoginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.NODE_ENV === 'test' ? 100 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many admin login attempts. Please wait 15 minutes and try again.',
    },
  },
});

/**
 * Strictly guards all /api/v1/admin/* endpoints using ONLY the dedicated
 * httpOnly admin session cookie issued against ADMIN_EMAIL / ADMIN_PASSWORD_HASH.
 * Normal user Bearer tokens and user refresh cookies are always rejected.
 */
export const requireEnvAdmin: RequestHandler = (req, _res, next) => {
  const configured = getConfiguredAdmin();
  if (!configured) {
    next(
      new HttpError(
        503,
        'ADMIN_NOT_CONFIGURED',
        'Admin credentials are not configured on this server (set ADMIN_EMAIL and ADMIN_PASSWORD_HASH).'
      )
    );
    return;
  }

  const token = req.cookies?.[ADMIN_SESSION_COOKIE];
  if (!token || typeof token !== 'string') {
    next(new HttpError(401, 'ADMIN_UNAUTHORIZED', 'Administrator login required'));
    return;
  }

  try {
    const payload = verifyAdminSessionToken(token);
    if (!constantTimeEmailMatch(payload.email, configured.email)) {
      next(new HttpError(401, 'ADMIN_SESSION_INVALID', 'Administrator session is invalid'));
      return;
    }
    req.user = { id: 'env-admin', role: 'ADMIN', email: configured.email };
    next();
  } catch {
    next(new HttpError(401, 'ADMIN_SESSION_INVALID', 'Administrator session expired or invalid'));
  }
};
