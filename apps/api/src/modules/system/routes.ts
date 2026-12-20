import { Router } from 'express';
import { prisma } from '../../db/prisma.js';
import { env } from '../../config/env.js';
import { getOcrProvider } from '../../integrations/ocr/index.js';
import { getVisionProvider } from '../../integrations/vision/index.js';
import { getObjectStorage } from '../../integrations/storage/index.js';
import { buildOpenApiSpec } from '../../lib/openapi.js';

export const systemRouter = Router();

systemRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'arogya-api', timestamp: new Date().toISOString() });
});

systemRouter.get('/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ready', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'not_ready', database: 'unavailable' });
  }
});

systemRouter.get('/integrations/status', async (_req, res) => {
  const ocr = getOcrProvider();
  const vision = getVisionProvider();
  const storage = getObjectStorage();
  const databaseConfigured = Boolean(process.env.DATABASE_URL);
  let databaseConnected = false;

  if (databaseConfigured) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      databaseConnected = true;
    } catch {
      databaseConnected = false;
    }
  }

  const isProd = env.NODE_ENV === 'production';
  res.json({
    database: {
      configured: databaseConfigured,
      connected: databaseConnected,
      ...(!isProd ? { setupDoc: 'docs/SETUP.md' } : {}),
    },
    ocr: {
      configured: ocr.configured,
      ...(!isProd ? { provider: ocr.name, setupDoc: 'docs/SETUP.md' } : {}),
    },
    vision: {
      configured: vision.configured,
      ...(!isProd ? { provider: vision.name, setupDoc: 'docs/SETUP.md' } : {}),
    },
    ...(!isProd
      ? {
          storage: { provider: storage.providerName, configured: true },
          jobRunner: env.JOB_RUNNER,
        }
      : {}),
    externalDatabases: {
      openFoodFacts: { configured: true, license: 'ODbL 1.0 / DbCL 1.0' },
      openBeautyFacts: { configured: true, license: 'ODbL 1.0 / DbCL 1.0' },
    },
  });
});

if (env.NODE_ENV !== 'production') {
  systemRouter.get('/docs', (_req, res) => {
    res.json(buildOpenApiSpec());
  });
}
