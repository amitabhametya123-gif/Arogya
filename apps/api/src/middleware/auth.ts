import type { RequestHandler } from 'express';
import { prisma } from '../db/prisma.js';
import { verifyAccessToken } from '../lib/crypto.js';
import { HttpError } from './errorHandler.js';

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, role: payload.role, email: payload.email };
    next();
  } catch {
    next(new HttpError(401, 'TOKEN_INVALID', 'Access token is invalid or expired'));
  }
};

export const requireAdmin: RequestHandler = async (req, _res, next) => {
  if (!req.user) {
    next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }
  if (req.user.role !== 'ADMIN') {
    next(new HttpError(403, 'FORBIDDEN', 'Administrator access required'));
    return;
  }
  try {
    // Re-check current DB role and active status so demoted/deleted admins lose access immediately
    const dbUser = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { role: true, deletedAt: true },
    });
    if (!dbUser || dbUser.deletedAt || dbUser.role !== 'ADMIN') {
      next(new HttpError(403, 'FORBIDDEN', 'Administrator access required'));
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
};
