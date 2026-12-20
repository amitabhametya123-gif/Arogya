import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.refreshToken',
      '*.apiKey',
      '*.GOOGLE_CLOUD_VISION_API_KEY',
      '*.ANTHROPIC_API_KEY',
      '*.GEMINI_API_KEY',
    ],
    censor: '[REDACTED]',
  },
});
