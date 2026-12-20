import { Worker } from 'bullmq';
import { env } from './config/env.js';
import { processScanJob, ProcessScanJobData } from './jobs/processors.js';
import { SCAN_QUEUE_NAME } from './jobs/queue.js';
import { logger } from './lib/logger.js';

const worker = new Worker<ProcessScanJobData>(
  SCAN_QUEUE_NAME,
  async (job) => {
    logger.info({ jobId: job.id, scanId: job.data.scanId }, 'Processing scan job');
    await processScanJob(job.data);
  },
  {
    connection: { url: env.REDIS_URL },
    concurrency: 3,
  }
);

worker.on('completed', (job) => {
  logger.info({ jobId: job.id }, 'Scan job completed');
});

worker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, err }, 'Scan job failed');
});

logger.info({ queue: SCAN_QUEUE_NAME }, 'AROGYA worker started');
