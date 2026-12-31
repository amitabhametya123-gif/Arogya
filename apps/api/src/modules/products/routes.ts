import { Router } from 'express';
import { z } from 'zod';
import {
  CompareProductsSchema,
  inferComparableGroup,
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
import { buildProductSourceInfo, normalizeBarcode } from './source.js';
import { scoreAndPersistProduct } from '../scoring/service.js';

export const productsRouter = Router();
productsRouter.use(requireAuth);

/**
 * Barcode-first lookup flow:
 * 1. Search our PostgreSQL database by unique barcode.
 * 2. If found, return score from our database.
 * 3. If not found, query Open Food Facts API by barcode, save into DB (source = "openfoodfacts"), return score.
 * 4. If not found anywhere, return 404 asking user to upload a clear ingredient label photo.
 */
productsRouter.get(
  '/barcode/:barcode',
  validateParams(z.object({ barcode: z.string().trim().min(1).max(64) })),
  async (req, res, next) => {
    try {
      const cleanBarcode = normalizeBarcode(String(req.params.barcode));
      if (!cleanBarcode) {
        throw new HttpError(
          400,
          'INVALID_BARCODE',
          'Please enter a valid 8 to 14 digit product barcode.'
        );
      }

      const includeProductRelations = {
        brand: true,
        images: true,
        nutrition: true,
        ingredients: {
          orderBy: { position: 'asc' as const },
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
          orderBy: { createdAt: 'desc' as const },
          take: 1,
        },
      };

      // Step 1: Check our own PostgreSQL database by barcode first
      let product = await prisma.product.findUnique({
        where: { barcode: cleanBarcode },
        include: includeProductRelations,
      });
      let lookupOrigin: 'database' | 'openfoodfacts' | 'openbeautyfacts' = 'database';

      // Step 2: If not found, query Open Food Facts API by barcode
      if (!product) {
        const dto = await openFoodFactsClient.getProductByBarcode(cleanBarcode);
        if (dto) {
          const saved = await upsertExternalProduct(dto);
          product = await prisma.product.findUnique({
            where: { id: saved.id },
            include: includeProductRelations,
          });
          lookupOrigin = 'openfoodfacts';
        }
      }

      // Step 3: If not found anywhere, ask user to upload ingredient label photo
      if (!product) {
        throw new HttpError(
          404,
          'PRODUCT_NOT_FOUND',
          'Product not found in our database or Open Food Facts. Please upload a clear photo of the ingredient label.',
          {
            found: false,
            barcode: cleanBarcode,
            lookupSource: 'none',
            nextAction: 'UPLOAD_INGREDIENTS_PHOTO',
          }
        );
      }

      // Use existing scoring logic without modification
      let analysis = product.analysisResults[0];
      if (!analysis || lookupOrigin !== 'database') {
        const computed = await scoreAndPersistProduct(product.id);
        analysis = computed.saved!;
      }

      const dataSourceInfo = buildProductSourceInfo(product, lookupOrigin);

      res.json({
        found: true,
        lookupSource: lookupOrigin,
        product: {
          ...product,
          dataSourceInfo,
        },
        analysis,
        dataSourceInfo,
        disclaimer: SCORE_DISCLAIMER,
      });
    } catch (err) {
      next(err);
    }
  }
);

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
                { normalizedName: { contains: normQ } },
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

      // If internal DB has no exact barcode match (or few text matches) and external search is enabled, query OFF / OBF and cache
      if (
        includeExternal &&
        q.length >= 2 &&
        page === 1 &&
        (isBarcode ? items.length === 0 : items.length < 3)
      ) {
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

      res.json({
        items: items.map((p) => ({
          ...p,
          dataSourceInfo: buildProductSourceInfo(p, 'database'),
        })),
        total,
        page,
        pageSize,
      });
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
      const ids: string[] = Array.from(new Set(req.body.productIds as string[]));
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

      const byId = new Map(products.map((p) => [p.id, p]));
      const ordered = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p));

      const enriched = [];
      for (const p of ordered) {
        let latest: (typeof p.analysisResults)[number] | null = p.analysisResults[0] ?? null;
        if (!latest) {
          try {
            const computed = await scoreAndPersistProduct(p.id);
            latest = computed.saved;
          } catch {
            latest = null;
          }
        }
        const highRiskAdditiveCount = p.ingredients.filter(
          (i) => i.ingredient?.additive?.riskLevel === 'HIGH'
        ).length;
        const allergenSet = new Set(
          p.ingredients.flatMap((i) => i.ingredient?.allergenTags ?? [])
        );

        enriched.push({
          ...p,
          dataSourceInfo: buildProductSourceInfo(p, 'database'),
          ingredientCount: p.ingredients.length,
          highRiskAdditiveCount,
          allergenCount: allergenSet.size,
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

      const dataSourceInfo = buildProductSourceInfo(product, 'database');
      const attribution = {
        source: dataSourceInfo.label,
        key: dataSourceInfo.key,
        verified: dataSourceInfo.verified,
        license: dataSourceInfo.license,
        url: dataSourceInfo.url,
      };

      res.json({
        ...product,
        dataSourceInfo,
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

      const lookupParam = String(req.query.lookup ?? '').toLowerCase();
      const lookupOrigin =
        lookupParam === 'openfoodfacts' || lookupParam === 'openbeautyfacts' || lookupParam === 'user_photo'
          ? lookupParam
          : 'database';
      const dataSourceInfo = buildProductSourceInfo(product, lookupOrigin);

      res.json({
        product: {
          ...product,
          dataSourceInfo,
        },
        analysis,
        dataSourceInfo,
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

      const group = inferComparableGroup({
        type: baseProduct.type,
        name: baseProduct.name,
        category: baseProduct.category,
        subcategory: baseProduct.subcategory,
      });

      const GROUP_SEARCH_TERMS: Record<string, string> = {
        noodles: 'whole wheat oats noodles',
        biscuits: 'multigrain digestive biscuits',
        chips: 'roasted makhana baked chips',
        beverages: 'sparkling water unsweetened drink',
        juices: '100 fruit juice no added sugar',
        cereals: 'rolled oats plain',
        sauces: 'no sugar added tomato ketchup',
        sweets: 'dark chocolate 70',
        dairy: 'plain yogurt dahi',
        bread: 'whole wheat bread',
        tea_coffee: 'green tea',
      };

      const fetchLocalPeers = () =>
        prisma.product.findMany({
          where: {
            type: baseProduct.type,
            id: { not: baseProduct.id },
            ...(group
              ? {
                  OR: [
                    { category: { contains: group.replace('_', ' '), mode: 'insensitive' as const } },
                    { name: { contains: group === 'chips' ? 'chip' : group === 'biscuits' ? 'biscuit' : group === 'noodles' ? 'noodle' : group === 'cereals' ? 'oat' : group.replace('_', ' '), mode: 'insensitive' as const } },
                    { category: { equals: baseProduct.category, mode: 'insensitive' as const } },
                    { dataCompleteness: { gte: 0.5 } },
                  ],
                }
              : { category: baseProduct.category }),
          },
          take: 60,
          include: {
            brand: true,
            images: { take: 1 },
            nutrition: true,
            ingredients: { include: { ingredient: { include: { additive: true } } } },
            analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 },
          },
        });

      let peers = await fetchLocalPeers();

      // Auto-score complete local peers that don't have a cached analysis yet
      for (const p of peers) {
        if (!p.analysisResults[0] && p.dataCompleteness >= 0.5) {
          try {
            const computed = await scoreAndPersistProduct(p.id);
            if (computed.saved) {
              p.analysisResults = [computed.saved];
            }
          } catch {
            // Skip if peer cannot be scored
          }
        }
      }

      const buildSelection = (peerList: typeof peers) => {
        const peerMap = new Map(peerList.map((p) => [p.id, p]));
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
          peerList.map((p) => {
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
          }),
          { minCompleteness: 0.5, minScoreDelta: 1, maxResults: 6 }
        );
        return selected.map((s) => ({ ...s, product: peerMap.get(s.productId) }));
      };

      let items = buildSelection(peers);

      // If fewer than 2 real comparable better alternatives exist locally for food, fetch real peers from OFF
      if (baseProduct.type === 'FOOD' && items.length < 2 && group && GROUP_SEARCH_TERMS[group]) {
        const extHits = await openFoodFactsClient.searchProducts(GROUP_SEARCH_TERMS[group]!, 6);
        for (const dto of extHits) {
          const upserted = await upsertExternalProduct(dto);
          await scoreAndPersistProduct(upserted.id).catch(() => {});
        }
        if (extHits.length > 0) {
          peers = await fetchLocalPeers();
          items = buildSelection(peers);
        }
      }

      res.json({
        baseProduct: {
          id: baseProduct.id,
          name: baseProduct.name,
          category: baseProduct.category,
          comparableGroup: group,
          totalScore: baseAnalysis.totalScore,
        },
        items,
        disclaimer: SCORE_DISCLAIMER,
      });
    } catch (err) {
      next(err);
    }
  }
);
