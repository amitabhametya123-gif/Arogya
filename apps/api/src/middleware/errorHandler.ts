import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { NotConfiguredError } from '../integrations/errors.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../db/prisma.js';

export class HttpError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found`,
    },
  });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request data',
        details: err.flatten(),
      },
    });
    return;
  }

  if (err instanceof NotConfiguredError) {
    res.status(503).json({
      error: {
        code: 'NOT_CONFIGURED',
        message: err.message,
        details: { service: err.service, setupDoc: err.setupDoc },
      },
    });
    return;
  }

  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({
      error: {
        code: 'FILE_TOO_LARGE',
        message: 'Uploaded image exceeds the maximum allowed size.',
      },
    });
    return;
  }

  if (
    err &&
    typeof err === 'object' &&
    'code' in err &&
    ((err as { code?: string }).code === 'LIMIT_FILE_COUNT' ||
      (err as { code?: string }).code === 'LIMIT_UNEXPECTED_FILE' ||
      (err as { code?: string }).code === 'LIMIT_PART_COUNT' ||
      (err as { code?: string }).code === 'LIMIT_FIELD_COUNT')
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_UPLOAD',
        message: 'Upload rejected: too many files or unexpected form field.',
      },
    });
    return;
  }

  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'P2025') {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Requested record was not found.',
      },
    });
    return;
  }

  if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'P2002') {
    res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'A record with those unique details already exists.',
      },
    });
    return;
  }

  const errName = err instanceof Error ? err.name : '';
  const errCode =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const errMessage = err instanceof Error ? err.message : '';

  const isDbUnavailable =
    errName === 'PrismaClientInitializationError' ||
    errCode === 'P1001' ||
    errCode === 'P1002' ||
    errCode === 'P1003' ||
    errCode === 'P1010' ||
    errCode === 'P2021' ||
    errCode === 'P2022' ||
    errMessage.includes('Environment variable not found: DATABASE_URL');

  if (isDbUnavailable) {
    logger.warn({ errCode, errName, requestId: req.requestId, path: req.path }, 'Database unavailable');
    res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message:
          'PostgreSQL database is not configured or not running on this server. Set DATABASE_URL, start PostgreSQL, and run migrations/seed (see docs/SETUP.md).',
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error';
  logger.error({ err, requestId: req.requestId, path: req.path }, 'Unhandled API error');

  // Best-effort ErrorEvent capture (never break response)
  void prisma.errorEvent
    .create({
      data: {
        scope: 'api',
        code: 'INTERNAL_ERROR',
        message: message.slice(0, 500),
        requestId: req.requestId,
        context: { method: req.method, path: req.path },
      },
    })
    .catch(() => {});

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    },
  });
};
