import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info(
    {
      port: env.PORT,
      env: env.NODE_ENV,
      jobRunner: env.JOB_RUNNER,
      storage: env.STORAGE_PROVIDER,
      ocrProvider: env.OCR_PROVIDER,
      visionProvider: env.VISION_PROVIDER,
    },
    'AROGYA API listening'
  );
});

const shutdown = (signal: string) => {
  logger.info({ signal }, 'Shutting down AROGYA API');
  server.close(() => process.exit(0));
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
