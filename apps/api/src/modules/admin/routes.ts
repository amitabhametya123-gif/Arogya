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
  CosmeticRuleSetConfigSchema,
  FoodRuleSetConfigSchema,
  PaginationQuerySchema,
} from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { scoreAndPersistProduct } from '../scoring/service.js';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

async function audit(actorId: string, action: string, entity: string, entityId: string, diff: unknown) {
  await prisma.auditLog.create({
    data: { actorId, action, entity, entityId, diff: diff as object },
  });
}

// ---- Stats & Errors ----
adminRouter.get('/stats', async (_req, res, next) => {
  try {
    const [
      users,
      products,
      ingredients,
      references,
      scans,
      pendingSubmissions,
      unverifiedProducts,
      errorsLast24h,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.product.count(),
      prisma.ingredient.count(),
      prisma.scientificReference.count(),
      prisma.scan.count(),
      prisma.productSubmission.count({ where: { status: 'PENDING' } }),
      prisma.product.count({ where: { verificationStatus: 'UNVERIFIED' } }),
      prisma.errorEvent.count({
        where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      }),
    ]);

    res.json({
      users,
      products,
      ingredients,
      references,
      scans,
      pendingSubmissions,
      unverifiedProducts,
      errorsLast24h,
    });
  } catch (err) {
    next(err);
  }
});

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

// ---- Users CRUD ----
adminRouter.get('/users', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const [items, total] = await Promise.all([
      prisma.user.findMany({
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
          _count: { select: { scans: true, favorites: true } },
        },
      }),
      prisma.user.count(),
    ]);
    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch(
  '/users/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(AdminUpdateUserSchema),
  async (req, res, next) => {
    try {
      const targetId = String(req.params.id);
      if (targetId === req.user!.id && req.body.role === 'USER') {
        throw new HttpError(409, 'SELF_DEMOTION_BLOCKED', 'Admins cannot remove their own admin role.');
      }
      const data: { role?: 'USER' | 'ADMIN'; name?: string } = {};
      if (req.body.role !== undefined) data.role = req.body.role;
      if (req.body.name !== undefined) data.name = req.body.name;
      const updated = await prisma.user.update({
        where: { id: targetId },
        data,
        select: { id: true, email: true, name: true, role: true, locale: true },
      });
      await audit(req.user!.id, 'UPDATE_USER', 'User', updated.id, data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);

// ---- Products & Verification Queue ----
adminRouter.get('/products', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const [items, total] = await Promise.all([
      prisma.product.findMany({
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { updatedAt: 'desc' },
        include: { brand: true },
      }),
      prisma.product.count(),
    ]);
    res.json({ items, total, page, pageSize });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/verification-queue', validateQuery(PaginationQuerySchema), async (req, res, next) => {
  try {
    const { page, pageSize } = req.query as unknown as { page: number; pageSize: number };
    const where = { verificationStatus: { in: ['UNVERIFIED' as const, 'PENDING' as const] } };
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
    res.json({ items, total, page, pageSize });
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
        data: { verificationStatus: req.body.status },
      });
      await audit(req.user!.id, 'VERIFY_PRODUCT', 'Product', updated.id, req.body);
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
      const data = {
        canonicalName: req.body.canonicalName,
        inciName: req.body.inciName ?? null,
        aliases: req.body.aliases,
        kind: req.body.kind,
        eNumber: req.body.eNumber ?? null,
        insNumber: req.body.insNumber ?? null,
        functions: req.body.functions,
        allergenTags: req.body.allergenTags,
        description: req.body.description ?? null,
        isVegan: req.body.isVegan ?? null,
        isVegetarian: req.body.isVegetarian ?? null,
      };
      const created = await prisma.ingredient.create({ data });
      await audit(req.user!.id, 'CREATE_INGREDIENT', 'Ingredient', created.id, data);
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
      await audit(req.user!.id, 'DELETE_INGREDIENT', 'Ingredient', String(req.params.id), {});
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
      const data = {
        title: req.body.title,
        organization: req.body.organization,
        url: req.body.url,
        year: req.body.year,
        summary: req.body.summary,
        evidenceType: req.body.evidenceType,
      };
      const created = await prisma.scientificReference.create({ data });
      await audit(req.user!.id, 'CREATE_REFERENCE', 'ScientificReference', created.id, data);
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
      await audit(req.user!.id, 'DELETE_REFERENCE', 'ScientificReference', String(req.params.id), {});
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
          reviewedByAdminId: req.body.markReviewed ? req.user!.id : null,
        },
      });
      await audit(req.user!.id, 'REVIEW_AI_CANDIDATE', 'ProductMatchCandidate', updated.id, req.body);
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
      const schema =
        req.body.type === 'FOOD' ? FoodRuleSetConfigSchema : CosmeticRuleSetConfigSchema;
      const checkedConfig = schema.safeParse(req.body.config);
      if (!checkedConfig.success) {
        throw new HttpError(400, 'INVALID_RULESET_CONFIG', 'Scoring rule config does not match product type.', checkedConfig.error.flatten());
      }
      const created = await prisma.scoringRuleSet.create({
        data: {
          type: req.body.type,
          version: req.body.version,
          changelog: req.body.changelog,
          config: checkedConfig.data as object,
          status: 'DRAFT',
          createdBy: req.user!.id,
        },
      });
      await audit(req.user!.id, 'CREATE_RULESET', 'ScoringRuleSet', created.id, {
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
      let validatedConfig: object | undefined;
      if (req.body.config !== undefined) {
        const schema =
          existing.type === 'FOOD' ? FoodRuleSetConfigSchema : CosmeticRuleSetConfigSchema;
        const checked = schema.safeParse(req.body.config);
        if (!checked.success) {
          throw new HttpError(400, 'INVALID_RULESET_CONFIG', 'Scoring rule config does not match rule set type.', checked.error.flatten());
        }
        validatedConfig = checked.data as object;
      }
      const updated = await prisma.scoringRuleSet.update({
        where: { id: existing.id },
        data: {
          ...(req.body.changelog !== undefined ? { changelog: req.body.changelog } : {}),
          ...(validatedConfig !== undefined ? { config: validatedConfig } : {}),
        },
      });
      await audit(req.user!.id, 'UPDATE_RULESET', 'ScoringRuleSet', updated.id, req.body);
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

      await audit(req.user!.id, 'PUBLISH_RULESET', 'ScoringRuleSet', published.id, {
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
      const submissionId = String(req.params.id);
      const changed = await prisma.productSubmission.updateMany({
        where: { id: submissionId, status: 'PENDING' },
        data: {
          status: 'APPROVED',
          reviewedBy: req.user!.id,
          reviewNote: req.body.note ?? null,
        },
      });
      if (changed.count !== 1) {
        const exists = await prisma.productSubmission.findUnique({ where: { id: submissionId }, select: { id: true } });
        if (!exists) throw new HttpError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found.');
        throw new HttpError(409, 'ALREADY_REVIEWED', 'Submission has already been reviewed.');
      }
      const updated = await prisma.productSubmission.findUniqueOrThrow({ where: { id: submissionId } });
      await audit(req.user!.id, 'APPROVE_SUBMISSION', 'ProductSubmission', updated.id, req.body);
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
      const submissionId = String(req.params.id);
      const changed = await prisma.productSubmission.updateMany({
        where: { id: submissionId, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          reviewedBy: req.user!.id,
          reviewNote: req.body.note ?? null,
        },
      });
      if (changed.count !== 1) {
        const exists = await prisma.productSubmission.findUnique({ where: { id: submissionId }, select: { id: true } });
        if (!exists) throw new HttpError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found.');
        throw new HttpError(409, 'ALREADY_REVIEWED', 'Submission has already been reviewed.');
      }
      const updated = await prisma.productSubmission.findUniqueOrThrow({ where: { id: submissionId } });
      await audit(req.user!.id, 'REJECT_SUBMISSION', 'ProductSubmission', updated.id, req.body);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  }
);
