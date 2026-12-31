import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import {
  AdminAiReviewPatchSchema,
  AdminCreateIngredientSchema,
  AdminCreateReferenceSchema,
  AdminCreateRuleSetSchema,
  AdminReviewDecisionSchema,
  AdminUpdateRuleSetSchema,
  AdminUpdateUserSchema,
  AdminUpdateVerificationSchema,
  normalizeToken,
  PaginationQuerySchema,
} from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import {
  adminLoginRateLimiter,
  clearAdminSessionCookie,
  getConfiguredAdmin,
  requireEnvAdmin,
  setAdminSessionCookie,
  signAdminSessionToken,
  verifyAdminCredentials,
} from '../../middleware/adminAuth.js';
import { csrfOriginCheck } from '../../middleware/csrf.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { buildProductSourceInfo, normalizeBarcode } from '../products/source.js';
import { scoreAndPersistProduct } from '../scoring/service.js';

export const adminRouter = Router();

const AdminLoginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(256),
});

const AdminProductEditSchema = z.object({
  name: z.string().trim().min(1).max(250).optional(),
  brandName: z.string().trim().max(150).nullable().optional(),
  category: z.string().trim().min(1).max(120).optional(),
  subcategory: z.string().trim().max(120).nullable().optional(),
  quantity: z.string().trim().max(80).nullable().optional(),
  barcode: z.string().trim().max(64).nullable().optional(),
  verified: z.boolean().optional(),
  verificationStatus: z.enum(['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED']).optional(),
});

// ---- Public Admin Auth Endpoints (separate httpOnly cookie session) ----
adminRouter.post(
  '/auth/login',
  csrfOriginCheck,
  adminLoginRateLimiter,
  validateBody(AdminLoginSchema),
  async (req, res, next) => {
    try {
      const configured = getConfiguredAdmin();
      if (!configured) {
        throw new HttpError(
          503,
          'ADMIN_NOT_CONFIGURED',
          'Admin credentials are not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD_HASH in .env.'
        );
      }

      const ok = await verifyAdminCredentials(req.body.email, req.body.password);
      if (!ok) {
        throw new HttpError(401, 'INVALID_ADMIN_CREDENTIALS', 'Invalid admin email or password.');
      }

      const token = signAdminSessionToken(configured.email);
      setAdminSessionCookie(res, token);
      res.json({ admin: { email: configured.email } });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post('/auth/logout', csrfOriginCheck, (_req, res) => {
  clearAdminSessionCookie(res);
  res.json({ ok: true });
});

// ---- Protect EVERY remaining /api/v1/admin/* route strictly on the server side ----
adminRouter.use(requireEnvAdmin);

adminRouter.get('/auth/me', (req, res) => {
  res.json({ admin: { email: req.user!.email } });
});

async function audit(
  adminEmail: string,
  action: string,
  entity: string,
  entityId: string,
  diff: unknown
) {
  await prisma.auditLog.create({
    data: {
      actorId: null,
      action,
      entity,
      entityId,
      diff: {
        adminEmail,
        ...(typeof diff === 'object' && diff !== null ? diff : { value: diff }),
      } as object,
    },
  });
}

// ---- Stats, Product Breakdown, Recent Scans & Errors ----
adminRouter.get('/stats', async (_req, res, next) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      newUsersToday,
      newUsersThisWeek,
      totalProducts,
      productsOwn,
      productsOff,
      productsObf,
      productsUserPhoto,
      unverifiedProducts,
      ingredients,
      references,
      totalScans,
      scansToday,
      pendingSubmissions,
      errorsLast24h,
      recentScanRows,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: startOfToday } } }),
      prisma.user.count({ where: { createdAt: { gte: startOfWeek } } }),
      prisma.product.count(),
      prisma.product.count({ where: { source: 'ADMIN' } }),
      prisma.product.count({ where: { source: 'OFF' } }),
      prisma.product.count({ where: { source: 'OBF' } }),
      prisma.product.count({ where: { source: 'USER' } }),
      prisma.product.count({ where: { verified: false } }),
      prisma.ingredient.count(),
      prisma.scientificReference.count(),
      prisma.scan.count(),
      prisma.scan.count({ where: { createdAt: { gte: startOfToday } } }),
      prisma.productSubmission.count({ where: { status: 'PENDING' } }),
      prisma.errorEvent.count({
        where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      }),
      prisma.scan.findMany({
        take: 15,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { name: true, email: true } },
          analysisResults: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: { product: { select: { id: true, name: true, source: true } } },
          },
        },
      }),
    ]);

    const recentScans = recentScanRows.map((s) => {
      const latest = s.analysisResults[0];
      return {
        id: s.id,
        kind: s.kind,
        status: s.status,
        createdAt: s.createdAt,
        userName: s.user?.name ?? 'Unknown',
        userEmail: s.user?.email ?? '',
        productId: latest?.product?.id ?? null,
        productName:
          latest?.product?.name ??
          (s.kind === 'PRODUCT' ? 'Product Photo Scan' : 'Ingredient Label Scan'),
        score: latest?.totalScore ?? null,
        rating: latest?.rating ?? null,
      };
    });

    res.json({
      users: totalUsers,
      totalUsers,
      newUsersToday,
      newUsersThisWeek,
      products: totalProducts,
      productsBySource: {
        own: productsOwn,
        openfoodfacts: productsOff,
        openbeautyfacts: productsObf,
        user_photo: productsUserPhoto,
      },
      ingredients,
      references,
      scans: totalScans,
      totalScans,
      scansToday,
      pendingSubmissions,
      unverifiedProducts,
      errorsLast24h,
      recentScans,
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get(
  '/scans',
  validateQuery(PaginationQuerySchema),
  async (req, res, next) => {
    try {
      const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
      const [rows, total] = await Promise.all([
        prisma.scan.findMany({
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: { createdAt: 'desc' },
          include: {
            user: { select: { name: true, email: true } },
            analysisResults: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: { product: { select: { id: true, name: true, source: true } } },
            },
          },
        }),
        prisma.scan.count(),
      ]);

      const items = rows.map((s) => {
        const latest = s.analysisResults[0];
        return {
          id: s.id,
          kind: s.kind,
          status: s.status,
          createdAt: s.createdAt,
          userName: s.user?.name ?? 'Unknown',
          userEmail: s.user?.email ?? '',
          productId: latest?.product?.id ?? null,
          productName:
            latest?.product?.name ??
            (s.kind === 'PRODUCT' ? 'Product Photo Scan' : 'Ingredient Label Scan'),
          score: latest?.totalScore ?? null,
          rating: latest?.rating ?? null,
        };
      });

      res.json({ items, total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/errors', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const [items, total] = await Promise.all([
      prisma.errorEvent.findMany({
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.errorEvent.count(),
    ]);
    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

// ---- Users (Search + Pagination + Last Active) ----
adminRouter.get(
  '/users',
  validateQuery(
    PaginationQuerySchema.extend({
      q: z.string().trim().max(120).optional().default(''),
    })
  ),
  async (req, res, next) => {
    try {
      const { page, pageSize, q } = req.query as unknown as {
        page: number;
        pageSize: number;
        q: string;
      };

      const where: Prisma.UserWhereInput = q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {};

      const [rows, total] = await Promise.all([
        prisma.user.findMany({
          where,
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            locale: true,
            createdAt: true,
            updatedAt: true,
            sessions: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { createdAt: true },
            },
            scans: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { createdAt: true },
            },
            _count: { select: { scans: true, favorites: true } },
          },
        }),
        prisma.user.count({ where }),
      ]);

      const items = rows.map((u) => {
        const timestamps = [
          u.createdAt.getTime(),
          u.updatedAt.getTime(),
          ...(u.sessions[0] ? [u.sessions[0].createdAt.getTime()] : []),
          ...(u.scans[0] ? [u.scans[0].createdAt.getTime()] : []),
        ];
        const lastActive = new Date(Math.max(...timestamps));
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          locale: u.locale,
          createdAt: u.createdAt,
          lastActive,
          _count: u._count,
        };
      });

      res.json({ items, total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/users/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(AdminUpdateUserSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.user.update({
        where: { id: String(req.params.id) },
        data: req.body,
        select: { id: true, email: true, name: true, role: true, locale: true },
      });
      await audit(req.user!.email, 'UPDATE_USER', 'User', updated.id, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// ---- Products (Search + Filter + Pagination + Verify/Edit/Delete) ----
adminRouter.get(
  '/products',
  validateQuery(
    PaginationQuerySchema.extend({
      q: z.string().trim().max(120).optional().default(''),
      source: z.enum(['ALL', 'OFF', 'OBF', 'USER', 'ADMIN']).optional().default('ALL'),
      verified: z.enum(['all', 'true', 'false']).optional().default('all'),
    })
  ),
  async (req, res, next) => {
    try {
      const { page, pageSize, q, source, verified } = req.query as unknown as {
        page: number;
        pageSize: number;
        q: string;
        source: 'ALL' | 'OFF' | 'OBF' | 'USER' | 'ADMIN';
        verified: 'all' | 'true' | 'false';
      };

      const where: Prisma.ProductWhereInput = {
        ...(source !== 'ALL' ? { source } : {}),
        ...(verified === 'true' ? { verified: true } : verified === 'false' ? { verified: false } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { barcode: { contains: q, mode: 'insensitive' } },
                { category: { contains: q, mode: 'insensitive' } },
                { brand: { name: { contains: q, mode: 'insensitive' } } },
              ],
            }
          : {}),
      };

      const [rows, total] = await Promise.all([
        prisma.product.findMany({
          where,
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: { updatedAt: 'desc' },
          include: {
            brand: true,
            analysisResults: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { totalScore: true, rating: true },
            },
          },
        }),
        prisma.product.count({ where }),
      ]);

      const items = rows.map((p) => ({
        ...p,
        dataSourceInfo: buildProductSourceInfo(p, 'database'),
        latestScore: p.analysisResults[0]?.totalScore ?? null,
        latestRating: p.analysisResults[0]?.rating ?? null,
      }));

      res.json({ items, total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/products/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(AdminProductEditSchema),
  async (req, res, next) => {
    try {
      const productId = String(req.params.id);
      const existing = await prisma.product.findUnique({ where: { id: productId } });
      if (!existing) throw new HttpError(404, 'PRODUCT_NOT_FOUND', 'Product not found.');

      let brandId: string | null | undefined = undefined;
      if (req.body.brandName !== undefined) {
        if (!req.body.brandName) {
          brandId = null;
        } else {
          const normBrand = normalizeToken(req.body.brandName);
          const foundBrand = await prisma.brand.findFirst({ where: { normalizedName: normBrand } });
          if (foundBrand) {
            brandId = foundBrand.id;
          } else {
            const created = await prisma.brand.create({
              data: { name: req.body.brandName, normalizedName: normBrand },
            });
            brandId = created.id;
          }
        }
      }

      let cleanBarcode: string | null | undefined = undefined;
      if (req.body.barcode !== undefined) {
        cleanBarcode = req.body.barcode ? normalizeBarcode(req.body.barcode) : null;
        if (req.body.barcode && !cleanBarcode) {
          throw new HttpError(400, 'INVALID_BARCODE', 'Barcode must be 8 to 14 digits.');
        }
      }

      const nextVerified =
        req.body.verified !== undefined
          ? req.body.verified
          : req.body.verificationStatus !== undefined
          ? req.body.verificationStatus === 'VERIFIED'
          : undefined;
      const nextVerificationStatus =
        req.body.verificationStatus !== undefined
          ? req.body.verificationStatus
          : req.body.verified !== undefined
          ? req.body.verified
            ? 'VERIFIED'
            : 'UNVERIFIED'
          : undefined;

      try {
        const updated = await prisma.product.update({
          where: { id: productId },
          data: {
            ...(req.body.name !== undefined
              ? { name: req.body.name, normalizedName: normalizeToken(req.body.name) }
              : {}),
            ...(brandId !== undefined ? { brandId } : {}),
            ...(req.body.category !== undefined ? { category: req.body.category } : {}),
            ...(req.body.subcategory !== undefined ? { subcategory: req.body.subcategory } : {}),
            ...(req.body.quantity !== undefined ? { quantity: req.body.quantity } : {}),
            ...(cleanBarcode !== undefined ? { barcode: cleanBarcode } : {}),
            ...(nextVerified !== undefined ? { verified: nextVerified } : {}),
            ...(nextVerificationStatus !== undefined
              ? { verificationStatus: nextVerificationStatus }
              : {}),
          },
          include: { brand: true },
        });
        await audit(req.user!.email, 'UPDATE_PRODUCT', 'Product', updated.id, req.body);
        res.json({ ...updated, dataSourceInfo: buildProductSourceInfo(updated, 'database') });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new HttpError(409, 'DUPLICATE_BARCODE', 'Another product already uses this barcode.');
        }
        throw err;
      }
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.delete(
  '/products/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const productId = String(req.params.id);
      await prisma.product.delete({ where: { id: productId } });
      await audit(req.user!.email, 'DELETE_PRODUCT', 'Product', productId, {});
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/verification-queue', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const where = { verified: false };
    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'asc' },
        include: { brand: true },
      }),
      prisma.product.count({ where }),
    ]);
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
});

adminRouter.post(
  '/verification-queue',
  validateBody(AdminUpdateVerificationSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.product.update({
        where: { id: req.body.productId },
        data: {
          verificationStatus: req.body.status,
          verified: req.body.status === 'VERIFIED',
        },
      });
      await audit(req.user!.email, 'VERIFY_PRODUCT', 'Product', updated.id, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// ---- Ingredients CRUD ----
adminRouter.get('/ingredients', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const [items, total] = await Promise.all([
      prisma.ingredient.findMany({
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { canonicalName: 'asc' },
        include: { additive: true, cosmeticInfo: true, references: { include: { reference: true } } },
      }),
      prisma.ingredient.count(),
    ]);
    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

adminRouter.post(
  '/ingredients',
  validateBody(AdminCreateIngredientSchema),
  async (req, res, next) => {
    try {
      const created = await prisma.ingredient.create({ data: req.body });
      await audit(req.user!.email, 'CREATE_INGREDIENT', 'Ingredient', created.id, req.body);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.delete(
  '/ingredients/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      await prisma.ingredient.delete({ where: { id: String(req.params.id) } });
      await audit(req.user!.email, 'DELETE_INGREDIENT', 'Ingredient', String(req.params.id), {});
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// ---- Scientific References CRUD ----
adminRouter.get('/references', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const [items, total] = await Promise.all([
      prisma.scientificReference.findMany({
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { year: 'desc' },
      }),
      prisma.scientificReference.count(),
    ]);
    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

adminRouter.post(
  '/references',
  validateBody(AdminCreateReferenceSchema),
  async (req, res, next) => {
    try {
      const created = await prisma.scientificReference.create({ data: req.body });
      await audit(req.user!.email, 'CREATE_REFERENCE', 'ScientificReference', created.id, req.body);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.delete(
  '/references/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      await prisma.scientificReference.delete({ where: { id: String(req.params.id) } });
      await audit(req.user!.email, 'DELETE_REFERENCE', 'ScientificReference', String(req.params.id), {});
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// ---- AI Review Queue ----
adminRouter.get('/ai-review', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const where = {
      OR: [{ selected: true }, { rejected: true }],
    };
    const [items, total] = await Promise.all([
      prisma.productMatchCandidate.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          product: { include: { brand: true } },
          scan: { select: { id: true, status: true, createdAt: true } },
        },
      }),
      prisma.productMatchCandidate.count({ where }),
    ]);
    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch(
  '/ai-review',
  validateBody(AdminAiReviewPatchSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.productMatchCandidate.update({
        where: { id: req.body.candidateId },
        data: {
          reviewNote: req.body.note ?? null,
          reviewedByAdminId: null,
        },
      });
      await audit(req.user!.email, 'REVIEW_AI_CANDIDATE', 'ProductMatchCandidate', updated.id, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// ---- Scoring Rules (Draft -> Preview -> Immutable Publish) ----
adminRouter.get('/scoring-rules', async (_req, res, next) => {
  try {
    const items = await prisma.scoringRuleSet.findMany({
      orderBy: [{ type: 'asc' }, { createdAt: 'desc' }],
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

adminRouter.post(
  '/scoring-rules',
  validateBody(AdminCreateRuleSetSchema),
  async (req, res, next) => {
    try {
      const created = await prisma.scoringRuleSet.create({
        data: {
          type: req.body.type,
          version: req.body.version,
          changelog: req.body.changelog,
          config: req.body.config as object,
          status: 'DRAFT',
          createdBy: null,
        },
      });
      await audit(req.user!.email, 'CREATE_RULESET', 'ScoringRuleSet', created.id, {
        version: created.version,
        type: created.type,
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/scoring-rules/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(AdminUpdateRuleSetSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.scoringRuleSet.findUnique({ where: { id: String(req.params.id) } });
      if (!existing) throw new HttpError(404, 'RULESET_NOT_FOUND', 'Rule set not found.');
      if (existing.status !== 'DRAFT') {
        throw new HttpError(
          409,
          'RULESET_IMMUTABLE',
          'Published or archived scoring rule sets are immutable. Create a new draft version.'
        );
      }
      const updated = await prisma.scoringRuleSet.update({
        where: { id: existing.id },
        data: {
          ...(req.body.changelog !== undefined ? { changelog: req.body.changelog } : {}),
          ...(req.body.config !== undefined ? { config: req.body.config as object } : {}),
        },
      });
      await audit(req.user!.email, 'UPDATE_RULESET', 'ScoringRuleSet', updated.id, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post(
  '/scoring-rules/:id/preview',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const ruleSet = await prisma.scoringRuleSet.findUnique({ where: { id: String(req.params.id) } });
      if (!ruleSet) throw new HttpError(404, 'RULESET_NOT_FOUND', 'Rule set not found.');

      const sampleProducts = await prisma.product.findMany({
        where: { type: ruleSet.type },
        take: 10,
        include: { analysisResults: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });

      const diffs = [];
      for (const p of sampleProducts) {
        const preview = await scoreAndPersistProduct(p.id, {
          overrideRuleSet: { id: ruleSet.id, version: ruleSet.version, config: ruleSet.config },
        });
        const currentScore = p.analysisResults[0]?.totalScore ?? null;
        diffs.push({
          productId: p.id,
          productName: p.name,
          currentScore,
          previewScore: preview.result.totalScore,
          delta:
            currentScore !== null && preview.result.totalScore !== null
              ? preview.result.totalScore - currentScore
              : null,
          previewRating: preview.result.rating,
        });
      }

      res.json({ ruleSetId: ruleSet.id, version: ruleSet.version, sampleSize: diffs.length, diffs });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post(
  '/scoring-rules/:id/publish',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const ruleSet = await prisma.scoringRuleSet.findUnique({ where: { id: String(req.params.id) } });
      if (!ruleSet) throw new HttpError(404, 'RULESET_NOT_FOUND', 'Rule set not found.');
      if (ruleSet.status !== 'DRAFT') {
        throw new HttpError(409, 'ALREADY_PUBLISHED', 'Only DRAFT rule sets can be published.');
      }

      const [, published] = await prisma.$transaction([
        prisma.scoringRuleSet.updateMany({
          where: { type: ruleSet.type, status: 'ACTIVE' },
          data: { status: 'ARCHIVED' },
        }),
        prisma.scoringRuleSet.update({
          where: { id: ruleSet.id },
          data: { status: 'ACTIVE', publishedAt: new Date() },
        }),
      ]);

      await audit(req.user!.email, 'PUBLISH_RULESET', 'ScoringRuleSet', published.id, {
        version: published.version,
        type: published.type,
      });
      res.json(published);
    } catch (err) {
      next(err);
    }
  }
);

// ---- User Product Submissions ----
adminRouter.get('/submissions', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const [items, total] = await Promise.all([
      prisma.productSubmission.findMany({
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: { submitter: { select: { id: true, email: true, name: true } } },
      }),
      prisma.productSubmission.count(),
    ]);
    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

adminRouter.post(
  '/submissions/:id/approve',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(AdminReviewDecisionSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.productSubmission.update({
        where: { id: String(req.params.id) },
        data: {
          status: 'APPROVED',
          reviewedBy: null,
          reviewNote: req.body.note ?? null,
        },
      });
      await audit(req.user!.email, 'APPROVE_SUBMISSION', 'ProductSubmission', updated.id, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post(
  '/submissions/:id/reject',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(AdminReviewDecisionSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.productSubmission.update({
        where: { id: String(req.params.id) },
        data: {
          status: 'REJECTED',
          reviewedBy: null,
          reviewNote: req.body.note ?? null,
        },
      });
      await audit(req.user!.email, 'REJECT_SUBMISSION', 'ProductSubmission', updated.id, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);
