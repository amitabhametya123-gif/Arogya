import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { processScanJob, ProcessScanJobData } from './processors.js';

export const SCAN_QUEUE_NAME = 'arogya-scans';

let bullQueue: Queue<ProcessScanJobData> | null = null;

function getBullQueue(): Queue<ProcessScanJobData> {
  if (bullQueue) return bullQueue;
  bullQueue = new Queue<ProcessScanJobData>(SCAN_QUEUE_NAME, {
    connection: { url: env.REDIS_URL },
    defaultJobOptions: {
      attempts: 2,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  });
  return bullQueue;
}

export async function enqueueScanJob(data: ProcessScanJobData): Promise<void> {
  if (env.JOB_RUNNER === 'bullmq') {
    await getBullQueue().add('process-scan', data, { jobId: `scan-${data.scanId}-${Date.now()}` });
    return;
  }

  // Inline async execution for single-process local dev / test environments without Redis
  if (env.NODE_ENV === 'test') {
    await processScanJob(data);
  } else {
    setImmediate(() => {
      void processScanJob(data).catch((err) => {
        logger.error({ err, scanId: data.scanId }, 'Inline scan job failed');
      });
    });
  }
}
