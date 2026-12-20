import { Router } from 'express';
import { z } from 'zod';
import {
  CompareProductsSchema,
  NO_REFERENCE_TEXT,
  normalizeToken,
  ProductSearchQuerySchema,
  ProductSubmissionRequestSchema,
  SCORE_DISCLAIMER,
  selectComparableAlternatives,
} from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import {
  openBeautyFactsClient,
  openFoodFactsClient,
} from '../../integrations/openfoodfacts/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { upsertExternalProduct } from './importer.js';
import { scoreAndPersistProduct } from '../scoring/service.js';

export const productsRouter = Router();
productsRouter.use(requireAuth);

productsRouter.get(
  '/search',
  validateQuery(ProductSearchQuerySchema),
  async (req, res, next) => {
    try {
      const { q, type, category, includeExternal, page, pageSize } = req.query as unknown as {
        q: string;
        type?: 'FOOD' | 'COSMETIC';
        category?: string;
        includeExternal: boolean;
        page: number;
        pageSize: number;
      };

      const normQ = normalizeToken(q);
      const isBarcode = /^\d{8,14}$/.test(q.trim());

      // Check internal DB first
      const buildWhere = () => ({
        ...(type ? { type } : {}),
        ...(category ? { category: { contains: category, mode: 'insensitive' as const } } : {}),
        ...(q
          ? {
              OR: [
                ...(isBarcode ? [{ barcode: q.trim() }] : []),
                ...(normQ ? [{ normalizedName: { contains: normQ } }] : []),
                { name: { contains: q, mode: 'insensitive' as const } },
                { brand: { name: { contains: q, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      });

      let [items, total] = await Promise.all([
        prisma.product.findMany({
          where: buildWhere(),
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: { updatedAt: 'desc' },
          include: {
            brand: true,
            images: { take: 1 },
            analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 },
          },
        }),
        prisma.product.count({ where: buildWhere() }),
      ]);

      // If internal DB has few matches and external search is enabled, query OFF / OBF and cache
      if (includeExternal && q.length >= 2 && items.length < 3 && page === 1) {
        const client = type === 'COSMETIC' ? openBeautyFactsClient : openFoodFactsClient;
        const ext = isBarcode
          ? await client.getProductByBarcode(q.trim()).then((p) => (p ? [p] : []))
          : await client.searchProducts(q, 8);

        for (const dto of ext) {
          await upsertExternalProduct(dto);
        }
        if (ext.length > 0) {
          [items, total] = await Promise.all([
            prisma.product.findMany({
              where: buildWhere(),
              skip: (page - 1) * pageSize,
              take: pageSize,
              orderBy: { updatedAt: 'desc' },
              include: {
                brand: true,
                images: { take: 1 },
                analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 },
              },
            }),
            prisma.product.count({ where: buildWhere() }),
          ]);
        }
      }

      res.json({ items, total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.post(
  '/compare',
  validateBody(CompareProductsSchema),
  async (req, res, next) => {
    try {
      const ids: string[] = req.body.productIds;
      const products = await prisma.product.findMany({
        where: { id: { in: ids } },
        include: {
          brand: true,
          images: { take: 1 },
          nutrition: true,
          ingredients: {
            orderBy: { position: 'asc' },
            include: { ingredient: { include: { additive: true, cosmeticInfo: true } } },
          },
          analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });

      const enriched = [];
      for (const p of products) {
        let latest: (typeof p.analysisResults)[number] | null = p.analysisResults[0] ?? null;
        if (!latest) {
          const computed = await scoreAndPersistProduct(p.id);
          latest = computed.saved;
        }
        enriched.push({
          ...p,
          latestAnalysis: latest,
        });
      }

      res.json({ items: enriched, disclaimer: SCORE_DISCLAIMER });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.post(
  '/submissions',
  validateBody(ProductSubmissionRequestSchema),
  async (req, res, next) => {
    try {
      const submission = await prisma.productSubmission.create({
        data: {
          userId: req.user!.id,
          payload: req.body as object,
          images: req.body.imageKeys ?? [],
          status: 'PENDING',
        },
      });
      res.status(201).json(submission);
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.get(
  '/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const product = await prisma.product.findUnique({
        where: { id: String(req.params.id) },
        include: {
          brand: true,
          images: true,
          nutrition: true,
          ingredients: {
            orderBy: { position: 'asc' },
            include: {
              ingredient: {
                include: {
                  additive: true,
                  cosmeticInfo: true,
                  references: { include: { reference: true } },
                },
              },
            },
          },
        },
      });
      if (!product) {
        throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      }

      const attribution =
        product.source === 'OFF'
          ? {
              source: 'Open Food Facts',
              license: 'ODbL 1.0 / DbCL 1.0 / Images CC BY-SA',
              url: product.sourceUrl ?? 'https://world.openfoodfacts.org',
            }
          : product.source === 'OBF'
          ? {
              source: 'Open Beauty Facts',
              license: 'ODbL 1.0 / DbCL 1.0 / Images CC BY-SA',
              url: product.sourceUrl ?? 'https://world.openbeautyfacts.org',
            }
          : {
              source: `AROGYA ${product.source}`,
              license: 'Verified / User-submitted record',
              url: product.sourceUrl,
            };

      res.json({
        ...product,
        attribution,
        disclaimer: SCORE_DISCLAIMER,
        ingredientsWithNotices: product.ingredients.map((pi) => ({
          ...pi,
          referenceNotice:
            pi.ingredient && pi.ingredient.references.length === 0 ? NO_REFERENCE_TEXT : null,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.get(
  '/:id/analysis',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const includeEstimates = req.query.includeEstimates === 'true';
      const product = await prisma.product.findUnique({
        where: { id: String(req.params.id) },
        include: {
          brand: true,
          images: { take: 1 },
          nutrition: true,
          ingredients: {
            orderBy: { position: 'asc' },
            include: {
              ingredient: {
                include: {
                  additive: true,
                  cosmeticInfo: true,
                  references: { include: { reference: true } },
                },
              },
            },
          },
          analysisResults: {
            where: { includeEstimates },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      });
      if (!product) {
        throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      }

      let analysis = product.analysisResults[0];
      if (!analysis) {
        const computed = await scoreAndPersistProduct(product.id, { includeEstimates });
        analysis = computed.saved!;
      }

      res.json({
        product,
        analysis,
        disclaimer: SCORE_DISCLAIMER,
      });
    } catch (err) {
      next(err);
    }
  }
);

productsRouter.get(
  '/:id/alternatives',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const baseProduct = await prisma.product.findUnique({
        where: { id: String(req.params.id) },
        include: {
          brand: true,
          nutrition: true,
          ingredients: { include: { ingredient: { include: { additive: true } } } },
          analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });
      if (!baseProduct) {
        throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');
      }

      let baseAnalysis = baseProduct.analysisResults[0];
      if (!baseAnalysis) {
        const computed = await scoreAndPersistProduct(baseProduct.id);
        baseAnalysis = computed.saved!;
      }

      const peers = await prisma.product.findMany({
        where: {
          type: baseProduct.type,
          category: baseProduct.category,
          id: { not: baseProduct.id },
        },
        take: 40,
        include: {
          brand: true,
          images: { take: 1 },
          nutrition: true,
          ingredients: { include: { ingredient: { include: { additive: true } } } },
          analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });

      const peerMap = new Map(peers.map((p) => [p.id, p]));
      const baseNut =
        baseProduct.nutrition.find((n) => n.basis === 'PER_100G') ??
        baseProduct.nutrition.find((n) => n.basis === 'PER_100ML') ??
        null;

      const selected = selectComparableAlternatives(
        {
          id: baseProduct.id,
          type: baseProduct.type,
          name: baseProduct.name,
          brandName: baseProduct.brand?.name ?? null,
          category: baseProduct.category,
          subcategory: baseProduct.subcategory,
          totalScore: baseAnalysis.totalScore,
          completeness: baseAnalysis.completeness,
          nutrition: baseNut
            ? {
                sugars: baseNut.sugars,
                saturatedFat: baseNut.saturatedFat,
                salt: baseNut.salt,
                fibre: baseNut.fibre,
                protein: baseNut.protein,
              }
            : null,
          highRiskAdditiveCount: baseProduct.ingredients.filter(
            (i) => i.ingredient?.additive?.riskLevel === 'HIGH'
          ).length,
        },
        peers.map((p) => {
          const nut =
            p.nutrition.find((n) => n.basis === 'PER_100G') ??
            p.nutrition.find((n) => n.basis === 'PER_100ML') ??
            null;
          const ar = p.analysisResults[0];
          return {
            id: p.id,
            type: p.type,
            name: p.name,
            brandName: p.brand?.name ?? null,
            category: p.category,
            subcategory: p.subcategory,
            totalScore: ar?.totalScore ?? null,
            completeness: ar?.completeness ?? p.dataCompleteness,
            nutrition: nut
              ? {
                  sugars: nut.sugars,
                  saturatedFat: nut.saturatedFat,
                  salt: nut.salt,
                  fibre: nut.fibre,
                  protein: nut.protein,
                }
              : null,
            highRiskAdditiveCount: p.ingredients.filter(
              (i) => i.ingredient?.additive?.riskLevel === 'HIGH'
            ).length,
          };
        })
      );

      res.json({
        baseProduct: {
          id: baseProduct.id,
          name: baseProduct.name,
          category: baseProduct.category,
          totalScore: baseAnalysis.totalScore,
        },
        items: selected.map((s) => ({
          ...s,
          product: peerMap.get(s.productId),
        })),
        disclaimer: SCORE_DISCLAIMER,
      });
    } catch (err) {
      next(err);
    }
  }
);
