import { Router } from 'express';
import {
  DietaryPreferencesSchema,
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
} from '@arogya/shared';
import { env } from '../../config/env.js';
import { LOGIN_SECURITY } from '../../config/thresholds.js';
import { prisma } from '../../db/prisma.js';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  signAccessToken,
  verifyPassword,
} from '../../lib/crypto.js';
import { logger } from '../../lib/logger.js';
import { csrfOriginCheck } from '../../middleware/csrf.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { authEmailRateLimiter, authRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';

export const authRouter = Router();

const REFRESH_COOKIE_NAME = 'arogya_refresh';

export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE || env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/api/v1/auth',
    maxAge: env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  };
}

export function clearRefreshCookieOptions() {
  const { maxAge: _maxAge, ...rest } = refreshCookieOptions();
  return rest;
}

function serializeUser(u: {
  id: string;
  email: string;
  name: string;
  role: 'USER' | 'ADMIN';
  locale: string;
  dietaryPrefs: unknown;
  retainImages: boolean;
  createdAt: Date;
}) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    locale: u.locale,
    dietaryPrefs: DietaryPreferencesSchema.parse(u.dietaryPrefs ?? {}),
    retainImages: u.retainImages,
    createdAt: u.createdAt,
  };
}

async function issueSession(userId: string, userAgent?: string): Promise<string> {
  const token = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(token);
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: userAgent?.slice(0, 300),
    },
  });
  return token;
}

async function revokeExistingCookieSession(rawToken: unknown): Promise<void> {
  if (rawToken && typeof rawToken === 'string') {
    await prisma.session.updateMany({
      where: { tokenHash: hashOpaqueToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

authRouter.post(
  '/register',
  csrfOriginCheck,
  authRateLimiter,
  validateBody(RegisterRequestSchema),
  async (req, res, next) => {
    try {
      const { email, password, name, locale } = req.body;
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        // Generic message avoiding account enumeration where possible
        throw new HttpError(409, 'REGISTRATION_FAILED', 'Unable to register with those details.');
      }

      const passwordHash = await hashPassword(password);
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          name,
          locale,
          role: 'USER',
          dietaryPrefs: DietaryPreferencesSchema.parse({}),
        },
      });

      await revokeExistingCookieSession(req.cookies?.[REFRESH_COOKIE_NAME]);
      const accessToken = signAccessToken(user);
      const refreshToken = await issueSession(user.id, req.header('user-agent'));
      res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());

      res.status(201).json({
        accessToken,
        user: serializeUser(user),
      });
    } catch (err) {
      next(err);
    }
  }
);

let dummyPasswordHashPromise: Promise<string> | null = null;
function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword('arogya-dummy-timing-equalizer-value-123');
  }
  return dummyPasswordHashPromise;
}

authRouter.post(
  '/login',
  csrfOriginCheck,
  authRateLimiter,
  authEmailRateLimiter,
  validateBody(LoginRequestSchema),
  async (req, res, next) => {
    try {
      const { email, password } = req.body;
      const user = await prisma.user.findUnique({ where: { email } });

      if (!user || user.deletedAt) {
        // Equalize timing to avoid revealing whether an account exists
        await verifyPassword(await getDummyPasswordHash(), password);
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const now = new Date();
      if (user.lockedUntil && user.lockedUntil > now) {
        throw new HttpError(
          429,
          'ACCOUNT_LOCKED',
          'Too many failed sign-in attempts. Please wait and try again later.'
        );
      }

      const lockoutExpired = Boolean(user.lockedUntil && user.lockedUntil <= now);
      const ok = await verifyPassword(user.passwordHash, password);
      if (!ok) {
        const bumped = await prisma.user.update({
          where: { id: user.id },
          data: lockoutExpired
            ? { failedLoginAttempts: 1, lockedUntil: null }
            : { failedLoginAttempts: { increment: 1 } },
          select: { failedLoginAttempts: true },
        });
        if (bumped.failedLoginAttempts >= LOGIN_SECURITY.maxFailedAttempts) {
          await prisma.user.update({
            where: { id: user.id },
            data: {
              lockedUntil: new Date(Date.now() + LOGIN_SECURITY.lockoutMinutes * 60 * 1000),
            },
          });
        }
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });

      await revokeExistingCookieSession(req.cookies?.[REFRESH_COOKIE_NAME]);
      const accessToken = signAccessToken(user);
      const refreshToken = await issueSession(user.id, req.header('user-agent'));
      res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions());

      res.json({
        accessToken,
        user: serializeUser(user),
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post('/refresh', csrfOriginCheck, async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      throw new HttpError(401, 'REFRESH_MISSING', 'Refresh session not found.');
    }

    const tokenHash = hashOpaqueToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!session || session.expiresAt < new Date() || session.user.deletedAt) {
      res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
      throw new HttpError(401, 'REFRESH_INVALID', 'Session expired. Please sign in again.');
    }

    // Reuse detection: if a previously revoked refresh token is presented, revoke all user sessions
    if (session.revokedAt) {
      await prisma.session.updateMany({
        where: { userId: session.user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
      throw new HttpError(401, 'REFRESH_INVALID', 'Session revoked. Please sign in again.');
    }

    // Atomically rotate refresh token: prevent concurrent replay from minting multiple sessions
    const revoked = await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count !== 1) {
      res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
      throw new HttpError(401, 'REFRESH_INVALID', 'Session already rotated. Please sign in again.');
    }

    const newRefresh = await issueSession(session.user.id, req.header('user-agent'));
    const accessToken = signAccessToken(session.user);
    res.cookie(REFRESH_COOKIE_NAME, newRefresh, refreshCookieOptions());

    res.json({
      accessToken,
      user: serializeUser(session.user),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', csrfOriginCheck, async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (rawToken && typeof rawToken === 'string') {
      await prisma.session.updateMany({
        where: { tokenHash: hashOpaqueToken(rawToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/forgot-password',
  csrfOriginCheck,
  authRateLimiter,
  authEmailRateLimiter,
  validateBody(ForgotPasswordRequestSchema),
  async (req, res, next) => {
    try {
      const { email } = req.body;
      const user = await prisma.user.findUnique({ where: { email } });

      if (user && !user.deletedAt) {
        const token = generateOpaqueToken();
        await prisma.$transaction([
          prisma.passwordResetToken.updateMany({
            where: { userId: user.id, usedAt: null },
            data: { usedAt: new Date() },
          }),
          prisma.passwordResetToken.create({
            data: {
              userId: user.id,
              tokenHash: hashOpaqueToken(token),
              expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            },
          }),
        ]);
        // Email provider is not configured by default — log event without exposing token in API response
        logger.info(
          { userId: user.id },
          'Password reset token created (email delivery adapter not configured; see docs/SETUP.md)'
        );
      }

      // Always return the same neutral message to prevent account enumeration
      res.json({
        ok: true,
        message:
          'If an account matches that email, password reset instructions have been queued. (Note: email delivery requires SMTP setup in docs/SETUP.md.)',
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.post(
  '/reset-password',
  csrfOriginCheck,
  authRateLimiter,
  validateBody(ResetPasswordRequestSchema),
  async (req, res, next) => {
    try {
      const { token, password } = req.body;
      const record = await prisma.passwordResetToken.findUnique({
        where: { tokenHash: hashOpaqueToken(token) },
      });

      if (!record || record.usedAt || record.expiresAt < new Date()) {
        throw new HttpError(400, 'RESET_TOKEN_INVALID', 'Reset link is invalid or has expired.');
      }

      const passwordHash = await hashPassword(password);
      await prisma.$transaction([
        prisma.user.update({
          where: { id: record.userId },
          data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
        }),
        prisma.passwordResetToken.update({
          where: { id: record.id },
          data: { usedAt: new Date() },
        }),
        prisma.session.updateMany({
          where: { userId: record.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);

      res.clearCookie(REFRESH_COOKIE_NAME, clearRefreshCookieOptions());
      res.json({ ok: true, message: 'Password updated. Please sign in.' });
    } catch (err) {
      next(err);
    }
  }
);
