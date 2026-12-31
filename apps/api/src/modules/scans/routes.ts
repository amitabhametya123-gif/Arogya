import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  ConfirmScanSchema,
  MAX_IMAGES_PER_SCAN,
  MAX_UPLOAD_SIZE_BYTES,
  PaginationQuerySchema,
  UpdateScanTextSchema,
} from '@arogya/shared';
import { env } from '../../config/env.js';
import { prisma } from '../../db/prisma.js';
import { validateAndProcessImage } from '../../integrations/image/processor.js';
import { getObjectStorage } from '../../integrations/storage/index.js';
import { enqueueScanJob } from '../../jobs/queue.js';
import { requireAuth } from '../../middleware/auth.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { scanRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import {
  analyzeIngredientsText,
  scoreAndPersistProduct,
} from '../scoring/service.js';
import { upsertUserPhotoProduct } from '../products/importer.js';
import { buildProductSourceInfo, normalizeBarcode } from '../products/source.js';

export const scansRouter = Router();
scansRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Math.min(env.MAX_UPLOAD_SIZE_MB * 1024 * 1024, MAX_UPLOAD_SIZE_BYTES),
    files: Math.min(env.MAX_IMAGES_PER_SCAN, MAX_IMAGES_PER_SCAN),
  },
});

async function assertDailyQuota(userId: string) {
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const count = await prisma.scan.count({
    where: { userId, createdAt: { gte: startOfDay } },
  });
  if (count >= env.DAILY_SCAN_QUOTA) {
    throw new HttpError(
      429,
      'DAILY_QUOTA_EXCEEDED',
      `Daily scan quota (${env.DAILY_SCAN_QUOTA}) reached. Please try again tomorrow.`
    );
  }
}

async function handleCreateScan(
  kind: 'PRODUCT' | 'INGREDIENTS',
  userId: string,
  files: Express.Multer.File[] | undefined,
  rawBarcode?: string
) {
  await assertDailyQuota(userId);

  if (!files || files.length === 0) {
    throw new HttpError(400, 'NO_FILES', 'Please upload between 1 and 5 images.');
  }

  const maxBytes = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;
  const storage = getObjectStorage();
  const cleanBarcode = normalizeBarcode(rawBarcode);

  const processedList = [];
  for (const file of files) {
    const processed = await validateAndProcessImage(file.buffer, maxBytes);
    processedList.push(processed);
  }

  const scan = await prisma.scan.create({
    data: {
      userId,
      kind,
      status: 'UPLOADED',
      progressStage: 'uploading',
      metadata: cleanBarcode ? { barcode: cleanBarcode } : {},
    },
  });

  for (const p of processedList) {
    const storageKey = await storage.put(p.buffer, p.mimeType, p.extension);
    await prisma.scanImage.create({
      data: {
        scanId: scan.id,
        storageKey,
        mimeType: p.mimeType,
        sizeBytes: p.sizeBytes,
        width: p.width,
        height: p.height,
        sha256: p.sha256,
        qualityMetrics: p.qualityMetrics as unknown as object,
      },
    });
  }

  await enqueueScanJob({ scanId: scan.id });

  return prisma.scan.findUniqueOrThrow({
    where: { id: scan.id },
    include: {
      images: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
    },
  });
}

scansRouter.post(
  '/product',
  scanRateLimiter,
  upload.array('images', MAX_IMAGES_PER_SCAN),
  async (req, res, next) => {
    try {
      const rawBarcode = typeof req.body?.barcode === 'string' ? req.body.barcode : undefined;
      const scan = await handleCreateScan(
        'PRODUCT',
        req.user!.id,
        req.files as Express.Multer.File[] | undefined,
        rawBarcode
      );
      res.status(202).json(scan);
    } catch (err) {
      next(err);
    }
  }
);

scansRouter.post(
  '/ingredients',
  scanRateLimiter,
  upload.array('images', MAX_IMAGES_PER_SCAN),
  async (req, res, next) => {
    try {
      const rawBarcode = typeof req.body?.barcode === 'string' ? req.body.barcode : undefined;
      const scan = await handleCreateScan(
        'INGREDIENTS',
        req.user!.id,
        req.files as Express.Multer.File[] | undefined,
        rawBarcode
      );
      res.status(202).json(scan);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Allows creating a manual ingredient review session without requiring OCR credentials.
 */
scansRouter.post(
  '/ingredients/manual',
  validateBody(
    z.object({
      rawText: z.string().trim().min(1).max(25000),
      productType: z.enum(['FOOD', 'COSMETIC']).optional(),
      barcode: z.string().trim().max(64).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      await assertDailyQuota(req.user!.id);
      const cleanBarcode = normalizeBarcode(req.body.barcode);
      const scan = await prisma.scan.create({
        data: {
          userId: req.user!.id,
          kind: 'INGREDIENTS',
          detectedProductType: req.body.productType ?? null,
          status: 'NEEDS_REVIEW',
          progressStage: 'awaiting_review',
          metadata: {
            manualEntry: true,
            editedText: req.body.rawText,
            ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
          },
        },
      });
      res.status(201).json(scan);
    } catch (err) {
      next(err);
    }
  }
);

scansRouter.get(
  '/',
  validateQuery(
    PaginationQuerySchema.extend({
      kind: z.enum(['PRODUCT', 'INGREDIENTS']).optional(),
      status: z.enum(['UPLOADED', 'PROCESSING', 'NEEDS_REVIEW', 'COMPLETE', 'FAILED']).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const { page, pageSize, kind, status } = req.query as unknown as {
        page: number;
        pageSize: number;
        kind?: 'PRODUCT' | 'INGREDIENTS';
        status?: 'UPLOADED' | 'PROCESSING' | 'NEEDS_REVIEW' | 'COMPLETE' | 'FAILED';
      };

      const where = {
        userId: req.user!.id,
        ...(kind ? { kind } : {}),
        ...(status ? { status } : {}),
      };

      const [items, total] = await Promise.all([
        prisma.scan.findMany({
          where,
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: { createdAt: 'desc' },
          include: {
            images: {
              where: { deletedAt: null },
              take: 1,
              select: { id: true, width: true, height: true, qualityMetrics: true },
            },
            analysisResults: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: {
                product: { select: { id: true, name: true, type: true, category: true } },
              },
            },
          },
        }),
        prisma.scan.count({ where }),
      ]);

      res.json({ items, total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }
);

scansRouter.get(
  '/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const scan = await prisma.scan.findUnique({
        where: { id: String(req.params.id) },
        include: {
          images: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'asc' },
            include: { ocrResult: true },
          },
          candidates: {
            orderBy: { rank: 'asc' },
            include: {
              product: {
                include: { brand: true, images: { take: 1 } },
              },
            },
          },
          analysisResults: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: { product: { include: { brand: true } } },
          },
        },
      });
      if (!scan) {
        throw new HttpError(404, 'SCAN_NOT_FOUND', 'Scan not found.');
      }
      if (scan.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this scan.');
      }
      res.json(scan);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Authenticated, nosniff image streaming endpoint so uploads are never exposed as executable files.
 */
scansRouter.get(
  '/:id/images/:imageId',
  validateParams(z.object({ id: z.string().uuid(), imageId: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const scan = await prisma.scan.findUnique({
        where: { id: String(req.params.id) },
        select: { userId: true },
      });
      if (!scan) throw new HttpError(404, 'SCAN_NOT_FOUND', 'Scan not found.');
      if (scan.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }

      const image = await prisma.scanImage.findFirst({
        where: { id: String(req.params.imageId), scanId: String(req.params.id), deletedAt: null },
      });
      if (!image) throw new HttpError(404, 'IMAGE_NOT_FOUND', 'Image not found.');

      const buffer = await getObjectStorage().get(image.storageKey);
      res.setHeader('Content-Type', image.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

scansRouter.patch(
  '/:id/text',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(UpdateScanTextSchema),
  async (req, res, next) => {
    try {
      const scan = await prisma.scan.findUnique({
        where: { id: String(req.params.id) },
        include: { images: { orderBy: { createdAt: 'asc' }, include: { ocrResult: true } } },
      });
      if (!scan) throw new HttpError(404, 'SCAN_NOT_FOUND', 'Scan not found.');
      if (scan.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }

      const firstOcr = scan.images.find((i) => i.ocrResult)?.ocrResult;
      if (firstOcr) {
        await prisma.ocrResult.update({
          where: { id: firstOcr.id },
          data: { editedText: req.body.editedText },
        });
      }

      const updated = await prisma.scan.update({
        where: { id: scan.id },
        data: {
          detectedProductType: req.body.productType ?? scan.detectedProductType,
          cosmeticForm: req.body.cosmeticForm ?? scan.cosmeticForm,
          foodCategoryVariant: req.body.foodCategoryVariant ?? scan.foodCategoryVariant,
          metadata: {
            ...(typeof scan.metadata === 'object' && scan.metadata ? scan.metadata : {}),
            editedText: req.body.editedText,
            editedNutrition: req.body.nutrition ?? null,
            editedNutritionBasis: req.body.nutritionBasis ?? null,
            organicClaimConfirmed: req.body.organicClaimConfirmed ?? false,
          } as object,
        },
      });

      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

scansRouter.post(
  '/:id/images',
  scanRateLimiter,
  validateParams(z.object({ id: z.string().uuid() })),
  upload.array('images', MAX_IMAGES_PER_SCAN),
  async (req, res, next) => {
    try {
      const scan = await prisma.scan.findUnique({
        where: { id: String(req.params.id) },
        include: { images: { where: { deletedAt: null } } },
      });
      if (!scan) throw new HttpError(404, 'SCAN_NOT_FOUND', 'Scan not found.');
      if (scan.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }

      const files = req.files as Express.Multer.File[] | undefined;
      if (!files || files.length === 0) {
        throw new HttpError(400, 'NO_FILES', 'Please attach at least one image.');
      }
      if (scan.images.length + files.length > MAX_IMAGES_PER_SCAN) {
        throw new HttpError(
          400,
          'TOO_MANY_IMAGES',
          `A scan may contain at most ${MAX_IMAGES_PER_SCAN} images.`
        );
      }

      const storage = getObjectStorage();
      const maxBytes = env.MAX_UPLOAD_SIZE_MB * 1024 * 1024;
      for (const file of files) {
        const p = await validateAndProcessImage(file.buffer, maxBytes);
        const key = await storage.put(p.buffer, p.mimeType, p.extension);
        await prisma.scanImage.create({
          data: {
            scanId: scan.id,
            storageKey: key,
            mimeType: p.mimeType,
            sizeBytes: p.sizeBytes,
            width: p.width,
            height: p.height,
            sha256: p.sha256,
            qualityMetrics: p.qualityMetrics as unknown as object,
          },
        });
      }

      await enqueueScanJob({ scanId: scan.id });
      res.status(202).json({ ok: true, scanId: scan.id });
    } catch (err) {
      next(err);
    }
  }
);

scansRouter.post(
  '/:id/confirm',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(ConfirmScanSchema),
  async (req, res, next) => {
    try {
      const scan = await prisma.scan.findUnique({
        where: { id: String(req.params.id) },
        include: {
          images: { where: { deletedAt: null }, include: { ocrResult: true } },
          candidates: true,
        },
      });
      if (!scan) throw new HttpError(404, 'SCAN_NOT_FOUND', 'Scan not found.');
      if (scan.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }

      // Option 1: Product Photo Scan confirmation (mandatory user confirmation of candidate)
      if (req.body.productId) {
        await prisma.productMatchCandidate.updateMany({
          where: { scanId: scan.id, productId: req.body.productId },
          data: { selected: true, rejected: false },
        });
        await prisma.productMatchCandidate.updateMany({
          where: { scanId: scan.id, NOT: { productId: req.body.productId } },
          data: { selected: false, rejected: true },
        });

        const { result, saved } = await scoreAndPersistProduct(req.body.productId, {
          scanId: scan.id,
          includeEstimates: req.body.includeEstimates,
        });

        await prisma.scan.update({
          where: { id: scan.id },
          data: { status: 'COMPLETE', progressStage: 'complete', failureCode: null, failureMessage: null },
        });

        // Respect "do not store my images after analysis" privacy setting
        const user = await prisma.user.findUnique({
          where: { id: scan.userId },
          select: { retainImages: true },
        });
        if (user && !user.retainImages) {
          const storage = getObjectStorage();
          for (const img of scan.images) {
            await storage.delete(img.storageKey).catch(() => {});
          }
          await prisma.scanImage.updateMany({
            where: { scanId: scan.id },
            data: { deletedAt: new Date() },
          });
        }

        res.json({ scanId: scan.id, productId: req.body.productId, analysis: result, savedId: saved?.id });
        return;
      }

      // Record explicit candidate rejection feedback for admin AI review
      if (req.body.rejectedCandidateIds?.length) {
        await prisma.productMatchCandidate.updateMany({
          where: { scanId: scan.id, id: { in: req.body.rejectedCandidateIds } },
          data: { rejected: true, selected: false },
        });
      }

      // Option 2: Ingredients scan confirmation
      const meta = (scan.metadata as Record<string, unknown> | null) ?? {};
      const ocrCombined = scan.images
        .map((i) => i.ocrResult?.editedText ?? i.ocrResult?.rawText ?? '')
        .filter(Boolean)
        .join('\n');
      const finalText = (
        req.body.editedText ??
        (typeof meta.editedText === 'string' ? meta.editedText : '') ??
        ocrCombined
      ).trim();

      if (!finalText) {
        throw new HttpError(
          400,
          'MISSING_INGREDIENTS_TEXT',
          'Please provide or confirm the ingredient text before running analysis.'
        );
      }

      const productType = req.body.productType ?? scan.detectedProductType ?? 'FOOD';
      const nutrition =
        req.body.nutrition ?? (meta.editedNutrition as Record<string, number> | null) ?? null;
      const nutritionBasis =
        req.body.nutritionBasis ??
        (meta.editedNutritionBasis as 'PER_100G' | 'PER_100ML' | 'PER_SERVING' | undefined) ??
        'PER_100G';
      const organicClaimConfirmed =
        req.body.organicClaimConfirmed ?? Boolean(meta.organicClaimConfirmed);
      const effectiveBarcode = normalizeBarcode(
        req.body.barcode ?? (typeof meta.barcode === 'string' ? meta.barcode : null)
      );

      const analyzed = await analyzeIngredientsText({
        rawText: finalText,
        productType,
        cosmeticForm: req.body.cosmeticForm ?? (scan.cosmeticForm as 'LEAVE_ON' | undefined) ?? 'LEAVE_ON',
        foodCategoryVariant:
          req.body.foodCategoryVariant ?? (scan.foodCategoryVariant as 'GENERAL' | undefined) ?? 'GENERAL',
        nutrition,
        includeEstimates: req.body.includeEstimates,
        organicClaimConfirmed,
      });

      // Save/update product in PostgreSQL with source = "user_photo" and verified = false
      const { product: savedProduct, created: productCreated } = await upsertUserPhotoProduct({
        scanId: scan.id,
        barcode: effectiveBarcode,
        type: productType,
        name: req.body.productName ?? (typeof meta.productName === 'string' ? meta.productName : null),
        brandName: req.body.brandName ?? (typeof meta.brandName === 'string' ? meta.brandName : null),
        category: req.body.category ?? null,
        ingredientsText: finalText,
        nutrition,
        nutritionBasis,
        organicCertified: organicClaimConfirmed ? true : null,
        cosmeticForm:
          productType === 'COSMETIC'
            ? (req.body.cosmeticForm ?? (scan.cosmeticForm as string | undefined) ?? 'LEAVE_ON')
            : null,
        imageStorageKey: scan.images[0]?.storageKey ?? null,
        completeness: analyzed.result.completeness,
      });

      const dataSourceInfo = buildProductSourceInfo(savedProduct, 'user_photo');
      const dataSources = [
        savedProduct.source === 'USER'
          ? 'User-uploaded photo (unverified)'
          : dataSourceInfo.label,
      ];

      const saved = await prisma.analysisResult.create({
        data: {
          scanId: scan.id,
          productId: savedProduct.id,
          ruleSetId: analyzed.ruleSetId,
          ruleSetVersion: analyzed.result.ruleSetVersion,
          totalScore: analyzed.result.totalScore,
          rating: analyzed.result.rating,
          subScores: analyzed.result.subScores as unknown as object,
          positives: analyzed.result.positives as unknown as object,
          concerns: analyzed.result.concerns as unknown as object,
          missingInfo: analyzed.result.missingInfo as unknown as object,
          overrides: analyzed.result.overrides as unknown as object,
          allergenNotices: analyzed.result.allergenNotices as unknown as object,
          explanation: analyzed.result.explanation,
          calculationSteps: analyzed.result.calculationSteps as unknown as object,
          dataSources: dataSources as unknown as object,
          completeness: analyzed.result.completeness,
          includeEstimates: Boolean(req.body.includeEstimates),
        },
      });

      await prisma.scan.update({
        where: { id: scan.id },
        data: {
          status: 'COMPLETE',
          progressStage: 'complete',
          detectedProductType: productType,
          failureCode: null,
          failureMessage: null,
          metadata: {
            ...meta,
            barcode: effectiveBarcode,
            productId: savedProduct.id,
            lookupSource: 'user_photo',
            editedText: finalText,
            ingredientCards: analyzed.ingredientCards,
            contains: analyzed.contains,
            mayContain: analyzed.mayContain,
          } as object,
        },
      });

      // Respect "do not store my images after analysis" privacy setting
      const user = await prisma.user.findUnique({
        where: { id: scan.userId },
        select: { retainImages: true },
      });
      if (user && !user.retainImages) {
        const storage = getObjectStorage();
        for (const img of scan.images) {
          await storage.delete(img.storageKey).catch(() => {});
        }
        await prisma.scanImage.updateMany({
          where: { scanId: scan.id },
          data: { deletedAt: new Date() },
        });
      }

      res.json({
        scanId: scan.id,
        savedId: saved.id,
        productId: savedProduct.id,
        product: {
          ...savedProduct,
          dataSourceInfo,
        },
        productCreated,
        dataSourceInfo,
        productType,
        analysis: { ...analyzed.result, dataSources },
        ingredientCards: analyzed.ingredientCards,
        contains: analyzed.contains,
        mayContain: analyzed.mayContain,
      });
    } catch (err) {
      next(err);
    }
  }
);

scansRouter.delete(
  '/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const scan = await prisma.scan.findUnique({
        where: { id: String(req.params.id) },
        include: { images: true },
      });
      if (!scan) throw new HttpError(404, 'SCAN_NOT_FOUND', 'Scan not found.');
      if (scan.userId !== req.user!.id && req.user!.role !== 'ADMIN') {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }

      const storage = getObjectStorage();
      for (const img of scan.images) {
        await storage.delete(img.storageKey).catch(() => {});
      }

      await prisma.scan.delete({ where: { id: scan.id } });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);
